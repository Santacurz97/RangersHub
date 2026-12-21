/**
 * Tiny, dependency-free .xlsx reader for the team workbook.
 *
 * An .xlsx file is a ZIP archive of XML parts. Browsers already ship the two
 * primitives this reader needs — DecompressionStream('deflate-raw') and
 * DOMParser — so there is no reason to pull a full spreadsheet package into
 * the bundle just to read four simple sheets.
 *
 * It supports the formats Excel and WPS produce for ordinary workbooks:
 * shared strings, inline strings, cached formula values, numeric cells,
 * booleans and ZIP methods "store" and "deflate". ZIP64 / encrypted files
 * are intentionally rejected with a clear message.
 */

export type XlsxCell = string | number | boolean | null

interface ZipEntry {
  name: string
  method: number
  compressedSize: number
  uncompressedSize: number
  localOffset: number
}

const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
const MAX_UNCOMPRESSED_PART = 40 * 1024 * 1024

async function inflateRaw(input: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持解压 .xlsx 文件，请使用最新版 Chrome 或 Edge。')
  }
  const stream = new DecompressionStream('deflate-raw')
  const writer = stream.writable.getWriter()
  const writePromise = (async () => {
    await writer.write(input as unknown as BufferSource)
    await writer.close()
  })()
  const readPromise = new Response(stream.readable).arrayBuffer()
  await writePromise
  return new Uint8Array(await readPromise)
}

class ZipArchive {
  private readonly view: DataView
  private readonly entries = new Map<string, ZipEntry>()

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    this.index()
  }

  private index(): void {
    const { view, bytes } = this
    if (bytes.length < 22 || view.getUint32(0, true) !== LOCAL_SIGNATURE) {
      throw new Error('不是有效的 .xlsx 文件（文件头不正确）')
    }

    let eocd = -1
    const earliest = Math.max(0, bytes.length - 22 - 0xffff)
    for (let offset = bytes.length - 22; offset >= earliest; offset -= 1) {
      if (view.getUint32(offset, true) === EOCD_SIGNATURE) {
        eocd = offset
        break
      }
    }
    if (eocd < 0) throw new Error('不是有效的 .xlsx 文件（未找到 ZIP 目录）')

    const diskNumber = view.getUint16(eocd + 4, true)
    const centralDisk = view.getUint16(eocd + 6, true)
    const entriesOnDisk = view.getUint16(eocd + 8, true)
    const totalEntries = view.getUint16(eocd + 10, true)
    const centralSize = view.getUint32(eocd + 12, true)
    const centralOffset = view.getUint32(eocd + 16, true)
    if (
      diskNumber !== 0 ||
      centralDisk !== 0 ||
      entriesOnDisk !== totalEntries ||
      centralOffset === 0xffffffff ||
      centralSize === 0xffffffff
    ) {
      throw new Error('暂不支持分卷或 ZIP64 格式的 .xlsx，请用 Excel / WPS 重新另存为普通 .xlsx。')
    }

    const decoder = new TextDecoder('utf-8')
    let cursor = centralOffset
    for (let index = 0; index < totalEntries; index += 1) {
      if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== CENTRAL_SIGNATURE) {
        throw new Error('不是有效的 .xlsx 文件（ZIP 目录损坏）')
      }
      const flags = view.getUint16(cursor + 8, true)
      const method = view.getUint16(cursor + 10, true)
      const compressedSize = view.getUint32(cursor + 20, true)
      const uncompressedSize = view.getUint32(cursor + 24, true)
      const nameLength = view.getUint16(cursor + 28, true)
      const extraLength = view.getUint16(cursor + 30, true)
      const commentLength = view.getUint16(cursor + 32, true)
      const localOffset = view.getUint32(cursor + 42, true)
      const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength)
      const name = decoder.decode(nameBytes).replace(/\\/g, '/')
      cursor += 46 + nameLength + extraLength + commentLength

      if (name.endsWith('/')) continue
      if (flags & 0x1) throw new Error('文件已加密，请先取消密码保护后再导入。')
      if (compressedSize === 0xffffffff || localOffset === 0xffffffff) {
        throw new Error('暂不支持 ZIP64 格式的 .xlsx，请重新另存为普通 .xlsx。')
      }
      if (method !== 0 && method !== 8) {
        throw new Error(`工作表压缩格式不受支持（方法 ${method}），请用 Excel / WPS 重新另存。`)
      }
      if (uncompressedSize > MAX_UNCOMPRESSED_PART) {
        throw new Error('文件中的工作表内容过大，无法在浏览器中安全导入。')
      }
      this.entries.set(name, {
        name,
        method,
        compressedSize,
        uncompressedSize,
        localOffset,
      })
    }
  }

  has(name: string): boolean {
    return this.entries.has(name)
  }

  names(): string[] {
    return Array.from(this.entries.keys())
  }

  async readBytes(name: string): Promise<Uint8Array> {
    const entry = this.entries.get(name)
    if (!entry) throw new Error(`工作簿缺少内部文件：${name}`)
    const { view, bytes } = this
    const offset = entry.localOffset
    if (offset + 30 > bytes.length || view.getUint32(offset, true) !== LOCAL_SIGNATURE) {
      throw new Error('不是有效的 .xlsx 文件（压缩条目损坏）')
    }
    const nameLength = view.getUint16(offset + 26, true)
    const extraLength = view.getUint16(offset + 28, true)
    const start = offset + 30 + nameLength + extraLength
    const end = start + entry.compressedSize
    if (end > bytes.length) throw new Error('不是有效的 .xlsx 文件（数据不完整）')
    const compressed = bytes.subarray(start, end)
    const output = entry.method === 0 ? compressed.slice() : await inflateRaw(compressed)
    if (output.byteLength > MAX_UNCOMPRESSED_PART) {
      throw new Error('工作表解压后内容过大，已停止导入。')
    }
    return output
  }

  async readText(name: string): Promise<string> {
    return new TextDecoder('utf-8').decode(await this.readBytes(name))
  }
}

function childElements(node: Element): Element[] {
  return Array.from(node.childNodes).filter(
    (child): child is Element => child.nodeType === 1,
  )
}

function firstChild(node: Element, localName: string): Element | null {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 1 && (child as Element).localName === localName) {
      return child as Element
    }
  }
  return null
}

function allByLocalName(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagName('*')).filter(
    (element) => element.localName === localName,
  )
}

function parseXml(text: string, label: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error(`${label} 的 XML 内容无法解析`)
  }
  return doc
}

function attributeByLocalName(element: Element, localName: string): string | null {
  for (const attribute of Array.from(element.attributes)) {
    if (attribute.localName === localName) return attribute.value
  }
  return null
}

function normalizeZipPath(input: string): string {
  const parts: string[] = []
  for (const part of input.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return parts.join('/')
}

function resolveTarget(target: string): string {
  if (target.startsWith('/')) return normalizeZipPath(target.slice(1))
  return normalizeZipPath(`xl/${target}`)
}

function collectRichText(node: Element): string {
  let result = ''
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType !== 1) continue
    const element = child as Element
    if (element.localName === 'rPh') continue
    if (element.localName === 't') result += element.textContent ?? ''
    else result += collectRichText(element)
  }
  return result
}

function columnFromRef(ref: string): number {
  let column = 0
  for (const char of ref) {
    const code = char.charCodeAt(0)
    if (code >= 65 && code <= 90) column = column * 26 + (code - 64)
    else if (code >= 97 && code <= 122) column = column * 26 + (code - 96)
    else break
  }
  return Math.max(0, column - 1)
}

function parseSharedStrings(doc: Document | null): string[] {
  if (!doc) return []
  return allByLocalName(doc, 'si').map((item) => collectRichText(item))
}

function cellValue(
  cell: Element,
  sharedStrings: string[],
): XlsxCell {
  const type = cell.getAttribute('t') || 'n'
  const valueNode = firstChild(cell, 'v')
  const rawText = valueNode?.textContent ?? ''
  if (type === 's') {
    const index = Number(rawText)
    return Number.isInteger(index) ? sharedStrings[index] ?? null : null
  }
  if (type === 'inlineStr') {
    const inline = firstChild(cell, 'is')
    return inline ? collectRichText(inline) : null
  }
  if (type === 'str' || type === 'd') {
    return rawText === '' ? null : rawText
  }
  if (type === 'b') return rawText === '1'
  if (type === 'e') return null
  if (rawText.trim() === '') return null
  const numeric = Number(rawText)
  return Number.isFinite(numeric) ? numeric : rawText
}

function parseWorksheet(doc: Document, sharedStrings: string[]): XlsxCell[][] {
  const sheetData = allByLocalName(doc, 'sheetData')[0]
  if (!sheetData) return []
  const rows: XlsxCell[][] = []
  let implicitRow = 0
  for (const rowElement of childElements(sheetData)) {
    if (rowElement.localName !== 'row') continue
    const rowRef = Number(rowElement.getAttribute('r'))
    const rowIndex = Number.isInteger(rowRef) && rowRef > 0 ? rowRef - 1 : implicitRow
    implicitRow = rowIndex + 1
    if (rowIndex > 200000) throw new Error('工作表行数异常，无法导入。')
    const row: XlsxCell[] = []
    let implicitColumn = 0
    for (const cell of childElements(rowElement)) {
      if (cell.localName !== 'c') continue
      const ref = cell.getAttribute('r')
      const columnIndex = ref ? columnFromRef(ref) : implicitColumn
      implicitColumn = columnIndex + 1
      if (columnIndex > 5000) continue
      const value = cellValue(cell, sharedStrings)
      if (value !== null) row[columnIndex] = value
    }
    rows[rowIndex] = row
  }
  for (let index = 0; index < rows.length; index += 1) {
    if (!rows[index]) rows[index] = []
  }
  return rows
}

export interface XlsxWorkbook {
  sheetNames: string[]
  date1904: boolean
  readSheet(name: string): Promise<XlsxCell[][]>
}

export async function readXlsx(bytes: Uint8Array): Promise<XlsxWorkbook> {
  const zip = new ZipArchive(bytes)
  const workbookDoc = parseXml(await zip.readText('xl/workbook.xml'), '工作簿结构')
  const workbookPr = allByLocalName(workbookDoc, 'workbookPr')[0]
  const date1904Raw = workbookPr?.getAttribute('date1904') || ''
  const date1904 = date1904Raw === '1' || date1904Raw.toLowerCase() === 'true'

  const relsPath = 'xl/_rels/workbook.xml.rels'
  const relMap = new Map<string, string>()
  if (zip.has(relsPath)) {
    const relsDoc = parseXml(await zip.readText(relsPath), '工作簿关系')
    for (const relation of allByLocalName(relsDoc, 'Relationship')) {
      const id = relation.getAttribute('Id')
      const target = relation.getAttribute('Target')
      if (id && target) relMap.set(id, resolveTarget(target))
    }
  }

  const sheetPaths = new Map<string, string>()
  for (const sheet of allByLocalName(workbookDoc, 'sheet')) {
    const name = sheet.getAttribute('name')
    const relationId = attributeByLocalName(sheet, 'id')
    if (!name) continue
    const target = relationId ? relMap.get(relationId) : undefined
    if (target) sheetPaths.set(name, target)
  }
  if (sheetPaths.size === 0) {
    throw new Error('工作簿中没有找到可读取的工作表')
  }

  let sharedStrings: string[] = []
  const sharedPath =
    Array.from(relMap.values()).find((path) => path.endsWith('/sharedStrings.xml')) ||
    'xl/sharedStrings.xml'
  if (zip.has(sharedPath)) {
    const sharedDoc = parseXml(await zip.readText(sharedPath), '共享字符串')
    sharedStrings = parseSharedStrings(sharedDoc)
  }

  return {
    sheetNames: Array.from(sheetPaths.keys()),
    date1904,
    async readSheet(name: string): Promise<XlsxCell[][]> {
      const sheetPath = sheetPaths.get(name)
      if (!sheetPath) throw new Error(`工作簿缺少工作表「${name}」`)
      const sheetDoc = parseXml(
        await zip.readText(sheetPath),
        `工作表「${name}」`,
      )
      return parseWorksheet(sheetDoc, sharedStrings)
    },
  }
}
