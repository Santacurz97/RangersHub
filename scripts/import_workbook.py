"""Convert 数据表.xlsx into the normalized JSON consumed by the web app.

Usage:
    python scripts/import_workbook.py [workbook.xlsx] [output.json]

The original workbook is never modified. The 进球 / 助攻 sheets contain 58
match columns (they omit four matches without player-level records), while
出勤 and 战绩 contain all 62 matches. We align player columns by date instead
of by column position so that the missing matches never shift the data.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
from pathlib import Path
from typing import Any

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_INPUT = ROOT / "数据表.xlsx"
DEFAULT_OUTPUT = ROOT / "src" / "data" / "team.json"
EXCEL_EPOCH = dt.datetime(1899, 12, 30)
SEASON = "2026"


def clean_text(value: Any) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value)).strip()


def number(value: Any) -> float | int | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        result = round(float(value), 4)
        return int(result) if result.is_integer() else result
    text = clean_text(value)
    if text == "":
        return None
    try:
        result = round(float(text), 4)
        return int(result) if result.is_integer() else result
    except ValueError:
        return None


def serial_to_date(value: Any) -> str:
    if isinstance(value, (dt.datetime, dt.date)):
        return value.strftime("%Y-%m-%d")
    return (EXCEL_EPOCH + dt.timedelta(days=float(value))).strftime("%Y-%m-%d")


def parse_stat_header(value: Any) -> str:
    """Parse '1.8（提高班）' / '7月11日（黄冈人）' into an ISO date."""
    text = clean_text(value)
    match = re.match(r"^(\d{1,2})[.月](\d{1,2})日?", text)
    if not match:
        raise ValueError(f"无法识别统计表日期表头: {text!r}")
    month, day = int(match.group(1)), int(match.group(2))
    return f"{SEASON}-{month:02d}-{day:02d}"


def classify_result(raw: str) -> tuple[str, int | None, int | None]:
    score = re.search(r"(\d+)\s*比\s*(\d+)", raw)
    if score:
        gf, ga = int(score.group(1)), int(score.group(2))
        result = "win" if gf > ga else "loss" if gf < ga else "draw"
        return result, gf, ga
    if "胜" in raw:
        return "win", None, None
    if "平" in raw:
        return "draw", None, None
    return "unknown", None, None


def main() -> None:
    source = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT_INPUT
    output = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else DEFAULT_OUTPUT
    wb = openpyxl.load_workbook(source, data_only=True, read_only=False)

    # ---------- players: union of every sheet, keeping 出勤 order first ----------
    attendance_ws = wb["出勤"]
    attendance_headers = [clean_text(c.value) for c in attendance_ws[2]]
    attendance_columns: list[tuple[int, str]] = []
    for idx, header in enumerate(attendance_headers):
        if idx < 3 or not header:
            continue
        attendance_columns.append((idx, serial_to_date(header)))

    player_names: list[str] = []
    for row in attendance_ws.iter_rows(min_row=3, values_only=True):
        name = clean_text(row[1])
        if name and name not in player_names:
            player_names.append(name)
    for sheet_name, first_row in (("进球", 1), ("助攻", 1)):
        ws = wb[sheet_name]
        for row in ws.iter_rows(min_row=2, values_only=True):
            name = clean_text(row[1])
            if name and name not in player_names:
                player_names.append(name)

    id_by_name = {name: f"p{idx + 1:02d}" for idx, name in enumerate(player_names)}

    # ---------- matches ----------
    matches_ws = wb["战绩"]
    raw_matches: list[dict[str, Any]] = []
    for row in matches_ws.iter_rows(min_row=3, values_only=True):
        if row[1] is None:
            continue
        date = serial_to_date(row[1])
        result_raw = clean_text(row[6])
        result, gf, ga = classify_result(result_raw)
        guests = [clean_text(x) for x in row[7:11] if clean_text(x)]
        raw_matches.append(
            {
                "id": f"m{len(raw_matches) + 1:02d}",
                "seq": int(row[0]) if row[0] is not None else len(raw_matches) + 1,
                "date": date,
                "venue": clean_text(row[2]),
                "format": clean_text(row[3]),
                "attendanceRaw": clean_text(row[4]),
                "opponent": clean_text(row[5]),
                "resultRaw": result_raw,
                "result": result,
                "goalsFor": gf,
                "goalsAgainst": ga,
                "guests": guests,
                "scorers": [],
                "assisters": [],
                "attendees": [],
                "hasPlayerStats": False,
            }
        )

    by_date = {m["date"]: m for m in raw_matches}
    if len(by_date) != len(raw_matches):
        raise ValueError("战绩表中存在重复日期，无法按日期对齐统计表。")

    # ---------- attendance per match ----------
    for row in attendance_ws.iter_rows(min_row=3, values_only=True):
        name = clean_text(row[1])
        if not name:
            continue
        pid = id_by_name[name]
        for col_idx, date in attendance_columns:
            value = number(row[col_idx])
            if value is not None and value > 0:
                if date not in by_date:
                    raise ValueError(f"出勤表日期 {date} 不在战绩表中。")
                by_date[date]["attendees"].append(
                    {"playerId": pid, "name": name, "value": value}
                )

    # ---------- goals & assists by date ----------
    for sheet_name, field in (("进球", "scorers"), ("助攻", "assisters")):
        ws = wb[sheet_name]
        headers = [c.value for c in ws[1]]
        for col_idx in range(4, len(headers) + 1):
            if headers[col_idx - 1] is None:
                continue
            date = parse_stat_header(headers[col_idx - 1])
            if date not in by_date:
                raise ValueError(f"{sheet_name} 表日期 {date} 不在战绩表中。")
            match = by_date[date]
            match["hasPlayerStats"] = True
            entries: list[dict[str, Any]] = []
            for row in ws.iter_rows(min_row=2, values_only=True):
                name = clean_text(row[1])
                if not name:
                    continue
                value = number(row[col_idx - 1])
                if value is not None and value > 0:
                    entries.append(
                        {"playerId": id_by_name[name], "name": name, "value": value}
                    )
            entries.sort(key=lambda x: (-x["value"], x["name"]))
            match[field] = entries

    # ---------- player totals ----------
    def read_totals(sheet_name: str) -> dict[str, float | int]:
        totals: dict[str, float | int] = {}
        ws = wb[sheet_name]
        for row in ws.iter_rows(min_row=2, values_only=True):
            name = clean_text(row[1])
            if not name:
                continue
            value = number(row[2])
            totals[name] = value if value is not None else 0
        return totals

    goals_by_name = read_totals("进球")
    assists_by_name = read_totals("助攻")
    attendance_by_name = read_totals("出勤")

    players: list[dict[str, Any]] = []
    for name in player_names:
        players.append(
            {
                "id": id_by_name[name],
                "name": name,
                "goals": goals_by_name.get(name, 0),
                "assists": assists_by_name.get(name, 0),
                "attendance": attendance_by_name.get(name, 0),
            }
        )

    # ---------- validation ----------
    tracked = [m for m in raw_matches if m["hasPlayerStats"]]
    untracked_dates = sorted(set(by_date) - {m["date"] for m in tracked})
    complete = [m for m in raw_matches if m["goalsFor"] is not None and m["goalsAgainst"] is not None]
    if len(untracked_dates) != 4:
        raise ValueError(f"预期有 4 场无球员明细的比赛，实际为 {untracked_dates}")

    total_goals = sum(float(p["goals"]) for p in players)
    total_assists = sum(float(p["assists"]) for p in players)
    total_attendance = sum(float(p["attendance"]) for p in players)

    payload = {
        "meta": {
            "teamName": "流浪者",
            "teamNameEn": "WANDERERS FC",
            "season": SEASON,
            "sourceFile": source.name,
            "generatedAt": dt.datetime.now().isoformat(timespec="seconds"),
            "totalMatches": len(raw_matches),
            "statsMatches": len(tracked),
            "untrackedDates": untracked_dates,
            "completeScoreMatches": len(complete),
            "totalPlayerGoals": total_goals,
            "totalPlayerAssists": total_assists,
            "totalAttendance": total_attendance,
        },
        "players": players,
        "matches": raw_matches,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"Wrote {output}")
    print(
        f"players={len(players)} matches={len(raw_matches)} "
        f"statsMatches={len(tracked)} completeScores={len(complete)}"
    )
    print(
        f"playerGoals={total_goals} playerAssists={total_assists} "
        f"attendance={total_attendance}"
    )


if __name__ == "__main__":
    main()
