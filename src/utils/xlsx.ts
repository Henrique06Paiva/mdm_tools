const MAX_SPREADSHEET_BYTES = 15 * 1024 * 1024; // 15 MB
const ALLOWED_EXTENSIONS = [".xlsx", ".xls", ".csv"];

export async function readSpreadsheetMatrix(file: File): Promise<unknown[][]> {
  const lowerName = file.name.toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
    throw new Error(
      "Formato de arquivo inválido. Utilize planilhas .xlsx, .xls ou .csv.",
    );
  }

  if (file.size > MAX_SPREADSHEET_BYTES) {
    throw new Error("A planilha excede o limite de segurança de 15 MB.");
  }

  const [XLSX, buffer] = await Promise.all([
    import("xlsx"),
    file.arrayBuffer(),
  ]);

  // Desativa parsing de fórmulas, HTML e macros VBA para mitigar vetores de ReDoS/injeção
  const workbook = XLSX.read(buffer, {
    type: "array",
    cellFormula: false,
    cellHTML: false,
    cellNF: false,
    bookVBA: false,
    dense: true,
  });

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return [];
  }

  const worksheet = workbook.Sheets[firstSheetName];
  if (!worksheet) {
    return [];
  }

  return XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: "",
  });
}

export async function exportRecordsToExcel(options: {
  rows: Record<string, unknown>[];
  sheetName: string;
  fileName: string;
  headers?: string[];
  createBlob?: boolean;
}): Promise<Blob | null> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  const worksheet = options.headers
    ? XLSX.utils.json_to_sheet(options.rows, { header: options.headers })
    : XLSX.utils.json_to_sheet(options.rows);
  XLSX.utils.book_append_sheet(workbook, worksheet, options.sheetName);

  let blob: Blob | null = null;
  if (options.createBlob) {
    const wbout = XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
    blob = new Blob([wbout], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }

  XLSX.writeFile(workbook, options.fileName);
  return blob;
}
