import React, { useState, useEffect, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import { Modal } from '@pubhub/shared-ui';
import { Select } from '../../../ui/atoms/Select';
import { AccordionSection } from '../../../ui/molecules/Accordion';
import { InvoiceItem } from '../../../types/invoice.types';
import { Service } from '../../../types/service.types';
import { Book } from '../../../types/book.types';
import { Naskah } from '../../../types/data-master.types';
import { formatPrice, formatThousand, parseThousand } from '../../../utils/format';

export interface RequiredFieldDef {
  key: string;
  label: string;
  type: 'text' | 'number' | 'currency';
}

interface BulkItemsModalProps {
  open: boolean;
  onClose: () => void;
  onAddItems: (
    items: InvoiceItem[],
    meta?: {
      detectedCustomerName?: string;
      globalPacking?: number;
      globalOtherFee?: number;
      globalAdminFee?: number;
      globalShipping?: number;
    }
  ) => void;
  services: Service[];
  books: Book[];
  naskah: Naskah[];
  customerName: string;
  profileName?: string;
  requiredFields: RequiredFieldDef[];
  hasItemShippingColumn?: boolean;
  hasGlobalShipping?: boolean;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type ColumnTarget = string;

const BASE_COLUMN_TARGET_OPTIONS: Array<{ value: ColumnTarget; label: string }> = [
  { value: 'ignore', label: '-- Abaikan --' },
  { value: 'customer_name', label: 'Nama Pelanggan / Penerbit' },
  { value: 'item_title', label: 'Judul Item' },
  { value: 'quantity', label: 'Qty / Oplah' },
  { value: 'price', label: 'Harga Satuan' },
  { value: 'pages', label: 'Halaman' },
  { value: 'paper_type', label: 'Jenis Naskah / Spesifikasi' },
  { value: 'item_shipping_cost', label: 'Ongkos Kirim (Per Item)' },
  { value: 'add_to_shipping', label: '+ Tambah ke Ongkir Item' },
  { value: 'global_packing', label: 'Biaya Tambahan Global (Packing)' },
  { value: 'global_other_fee', label: 'Biaya Lain-lain (Global)' },
  { value: 'global_admin_fee', label: 'Biaya Admin (Global)' },
  { value: 'global_shipping', label: 'Ongkos Kirim (Global)' },
  { value: 'discount', label: 'Diskon' },
  { value: 'copyright_holder', label: 'Pemegang Hak Cipta' },
];

interface ParsedRow {
  id: string;
  rawTitle: string;
  item_title: string;
  quantity: number;
  price: number;
  pages?: string;
  paper_type?: string;
  item_shipping_cost?: number;
  discount?: number;
  copyright_holder?: string;
  book_id: number;
  naskah_id?: number;
  service_id?: number;
  package_name?: string;
  matchedSource?: 'Karya' | 'Naskah';
  [key: string]: any;
}

const stripListPrefix = (line: string): string => {
  return line.replace(/^\s*(?:\d+[.)]\s*|[-•*]\s+)/, '').trim();
};

const parseFlexibleNumber = (val: string): number | null => {
  const cleaned = val.replace(/rp\.?/gi, '').trim();
  if (!cleaned) return null;
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    return parseInt(cleaned.replace(/\./g, ''), 10);
  }
  if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
    return parseInt(cleaned.replace(/,/g, ''), 10);
  }
  const numeric = Number(cleaned.replace(/[^\d.-]/g, ''));
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
};

const splitCsvLine = (line: string): string[] => {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
};

const splitRowCells = (line: string): string[] => {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
  if (line.includes('|')) return line.split('|').map((c) => c.trim());
  if (line.includes(';')) return line.split(';').map((c) => c.trim());
  if (line.includes(',')) return splitCsvLine(line);
  return [line.trim()];
};

const HEADER_KEYWORDS = [
  'no',
  'tanggal',
  'penerbit',
  'nama buku',
  'judul',
  'order',
  'harga',
  'jumlah',
  'qty',
  'oplah',
  'hal',
  'total hal',
  'kertas',
  'ongkir',
  'ongkos kirim',
  'packing',
  'biaya lain',
  'lain-lain',
  'diskon',
  'ukuran',
  'item',
  'layanan',
  'paket',
  'total tagihan',
];

const isLikelyHeaderRow = (cells: string[]): boolean => {
  if (cells.length < 2) return false;
  let hits = 0;
  for (const cell of cells) {
    const lower = cell.toLowerCase().trim();
    if (HEADER_KEYWORDS.some((kw) => lower === kw || lower.includes(kw))) {
      hits++;
    }
  }
  return hits >= 2;
};

const guessColumnTargetFromHeader = (
  header: string,
  requiredFields: RequiredFieldDef[] = [],
  hasItemShippingColumn: boolean = true,
  colIdx: number = -1
): ColumnTarget => {
  const h = header.toLowerCase().trim();
  if (!h || h.includes('tanggal') || h.includes('total harga') || h.includes('total tagihan')) {
    return 'ignore';
  }
  if ((h === 'no' || h === 'no.') && colIdx === 0) {
    return 'ignore';
  }

  // Exact match with active RINCIAN ITEM schema field labels
  const exactField = requiredFields.find((f) => f.label.toLowerCase().trim() === h);
  if (exactField && exactField.key !== 'package_name') {
    return exactField.key;
  }

  if (h === 'no' || h === 'no.') {
    return 'ignore';
  }

  if (h.includes('penerbit') || h.includes('pelanggan') || h.includes('customer')) {
    return 'customer_name';
  }
  if (h.includes('nama buku') || h.includes('judul') || h === 'order' || h.includes('buku / order') || h === 'item' || h === 'uraian' || h === 'keterangan') {
    return 'item_title';
  }
  if (h.includes('total hal') || h === 'hal' || h === 'hal bw' || h.includes('halaman')) {
    return 'pages';
  }
  if (h.includes('jenis kertas') || h.includes('jenis naskah') || h.includes('kertas') || h === 'ukuran' || h === 'finishing' || h === 'laminasi') {
    return 'paper_type';
  }
  if (h.includes('harga per') || h === 'harga' || h.includes('cetak/pcs') || h.includes('harga satuan')) {
    return 'price';
  }
  if (h.includes('jumlah') || h.includes('jml') || h.includes('oplah') || h === 'qty') {
    return 'quantity';
  }
  if (h.includes('packing')) {
    return 'global_packing';
  }
  if (h.includes('biaya lain') || h.includes('lain-lain')) {
    return 'global_other_fee';
  }
  if (h.includes('biaya admin') || h === 'admin') {
    return 'global_admin_fee';
  }
  if (h.includes('ongkos kirim') || h.includes('ongkir')) {
    return hasItemShippingColumn ? 'item_shipping_cost' : 'global_shipping';
  }
  if (h.includes('diskon') || h.includes('discount')) {
    return 'discount';
  }
  if (h.includes('hak cipta') || h.includes('copyright')) {
    return 'copyright_holder';
  }
  return 'ignore';
};

export const BulkItemsModal: React.FC<BulkItemsModalProps> = ({
  open,
  onClose,
  onAddItems,
  services,
  books,
  naskah,
  customerName,
  profileName = '',
  requiredFields,
  hasItemShippingColumn = true,
  hasGlobalShipping = false,
  showToast,
}) => {
  const [rawText, setRawText] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [titleFormat, setTitleFormat] = useState<'title_only' | 'service_first' | 'book_first'>('title_only');
  const [defaultQty, setDefaultQty] = useState<number>(1);
  const [defaultPrice, setDefaultPrice] = useState<number>(0);
  const [defaultDiscount, setDefaultDiscount] = useState<number>(0);
  const [defaultDiscountType, setDefaultDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [autoMatchMaster, setAutoMatchMaster] = useState<boolean>(true);
  const [extraDefaults, setExtraDefaults] = useState<Record<string, any>>({});
  const [rowOverrides, setRowOverrides] = useState<Record<string, Partial<ParsedRow>>>({});
  const [removedRowIds, setRemovedRowIds] = useState<Set<string>>(new Set());

  // Multi-column table mapping state
  const [skipFirstRow, setSkipFirstRow] = useState<boolean>(false);
  const [columnMappings, setColumnMappings] = useState<ColumnTarget[]>([]);
  const [expandedSection, setExpandedSection] = useState<number[]>([]);
  const [showPasteModal, setShowPasteModal] = useState<boolean>(false);
  const [pasteModalMode, setPasteModalMode] = useState<'paste' | 'edit'>('paste');
  const [pasteDraft, setPasteDraft] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const columnTargetOptions = useMemo(() => {
    const map = new Map<string, string>();
    BASE_COLUMN_TARGET_OPTIONS.forEach((opt) => map.set(opt.value, opt.label));
    requiredFields.forEach((f) => {
      if (f.key !== 'package_name' && !map.has(f.key)) {
        map.set(f.key, f.label);
      }
    });
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [requiredFields]);

  const extraFields = useMemo(
    () =>
      requiredFields.filter(
        (f) =>
          f.key !== 'item_title' &&
          f.key !== 'package_name' &&
          f.key !== 'quantity' &&
          f.key !== 'price' &&
          f.key !== 'discount'
      ),
    [requiredFields]
  );

  useEffect(() => {
    if (!open) return;
    const initExtra: Record<string, any> = {};
    extraFields.forEach((f) => {
      if (f.key === 'copyright_holder') {
        initExtra[f.key] = customerName || '';
      } else if (f.key === 'item_shipping_cost') {
        initExtra[f.key] = 0;
      } else {
        initExtra[f.key] = '';
      }
    });
    setExtraDefaults(initExtra);
  }, [open, extraFields, customerName]);

  const rawTable = useMemo(() => {
    if (!rawText.trim()) return { rows: [] as string[][], maxCols: 0, hasHeader: false, headerRowIndex: -1 };
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    const allRows = lines
      .map(splitRowCells)
      .filter((cells) => cells.some((c) => c.trim().length > 0));

    // Scan first 15 rows for a header row (skips title/subtitle rows above it)
    const detectedHeaderIdx = allRows.slice(0, 15).findIndex(isLikelyHeaderRow);
    const rows = detectedHeaderIdx > 0 ? allRows.slice(detectedHeaderIdx) : allRows;
    const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
    const hasHeader = detectedHeaderIdx >= 0;
    return { rows, maxCols, hasHeader, headerRowIndex: detectedHeaderIdx };
  }, [rawText]);

  // Auto-initialize column mappings whenever rawTable structure changes
  useEffect(() => {
    setSkipFirstRow(rawTable.hasHeader);
    if (rawTable.hasHeader) {
      const guessed = Array.from({ length: rawTable.maxCols }, (_, idx) =>
        guessColumnTargetFromHeader(rawTable.rows[0]?.[idx] || '', requiredFields, hasItemShippingColumn, idx)
      );
      // Fallback: pastikan selalu ada kolom yang dipetakan ke item_title jika ada kolom teks yang terabaikan
      if (!guessed.includes('item_title') && rawTable.rows.length > 1) {
        const sampleRow = rawTable.rows[1] || [];
        const fallbackTitleIdx = guessed.findIndex((target, idx) => {
          if (target !== 'ignore') return false;
          const cell = (sampleRow[idx] ?? '').trim();
          if (!cell) return false;
          if (idx === 0 && /^\d+[.)]?$/.test(cell)) return false;
          return parseFlexibleNumber(cell) === null;
        });
        if (fallbackTitleIdx >= 0) {
          guessed[fallbackTitleIdx] = 'item_title';
        }
      }
      setColumnMappings(guessed);
      return;
    }

    if (rawTable.maxCols <= 3) {
      if (rawTable.maxCols === 1) setColumnMappings(['item_title']);
      else if (rawTable.maxCols === 2) setColumnMappings(['item_title', 'quantity']);
      else if (rawTable.maxCols === 3) setColumnMappings(['item_title', 'quantity', 'price']);
      else setColumnMappings([]);
      return;
    }

    const fallback: ColumnTarget[] = Array.from({ length: rawTable.maxCols }, (_, idx) =>
      idx === 0 ? 'item_title' : 'ignore'
    );
    setColumnMappings(fallback);
  }, [rawTable, requiredFields, hasItemShippingColumn]);

  const selectedService = useMemo(
    () => services.find((s) => String(s.id) === selectedServiceId),
    [services, selectedServiceId]
  );

  const handleServiceChange = (srvId: string) => {
    setSelectedServiceId(srvId);
    const srv = services.find((s) => String(s.id) === srvId);
    if (srv) {
      if (defaultPrice === 0) {
        setDefaultPrice(srv.price || 0);
      }
      if (titleFormat === 'title_only') {
        setTitleFormat('service_first');
      }
    } else {
      setTitleFormat('title_only');
    }
  };

  const parsedRows = useMemo<ParsedRow[]>(() => {
    if (rawTable.rows.length === 0) return [];

    const startIndex = skipFirstRow ? 1 : 0;
    const dataRows = rawTable.rows.slice(startIndex);
    const result: ParsedRow[] = [];

    dataRows.forEach((cells, idx) => {
      const rowKey = `row-${idx}-${cells.join('|')}`;
      if (removedRowIds.has(rowKey)) return;

      let rawTitle = '';
      let qty = defaultQty || 1;
      let price = defaultPrice || 0;
      let pages: string | undefined = undefined;
      let paperType: string | undefined = undefined;
      let shippingCost = 0;
      let hasShippingCol = false;
      let discount = defaultDiscount || 0;
      let copyrightHolder: string | undefined = undefined;
      let customerNameCol: string | undefined = undefined;
      let globalPackingVal = 0;
      let globalOtherFeeVal = 0;
      let globalAdminFeeVal = 0;
      let globalShippingVal = 0;
      const customFields: Record<string, any> = {};

      columnMappings.forEach((target, colIdx) => {
        const val = (cells[colIdx] ?? '').trim();
        if (!val || target === 'ignore') return;

        if (target === 'customer_name') {
          if (!customerNameCol) customerNameCol = val;
        } else if (target === 'item_title') {
          rawTitle = rawTitle ? `${rawTitle} ${stripListPrefix(val)}` : stripListPrefix(val);
        } else if (target === 'quantity') {
          const n = parseFlexibleNumber(val);
          if (n !== null && n > 0) qty = Math.floor(n);
        } else if (target === 'price') {
          const n = parseFlexibleNumber(val);
          if (n !== null) price = n;
        } else if (target === 'pages') {
          pages = val;
        } else if (target === 'paper_type') {
          paperType = paperType ? `${paperType}, ${val}` : val;
        } else if (target === 'item_shipping_cost') {
          const n = parseFlexibleNumber(val);
          if (n !== null) {
            shippingCost += n;
            hasShippingCol = true;
          }
        } else if (target === 'add_to_shipping') {
          const n = parseFlexibleNumber(val);
          if (n !== null) {
            shippingCost += n;
            hasShippingCol = true;
          }
        } else if (target === 'global_packing') {
          const n = parseFlexibleNumber(val);
          if (n !== null) globalPackingVal += n;
        } else if (target === 'global_other_fee') {
          const n = parseFlexibleNumber(val);
          if (n !== null) globalOtherFeeVal += n;
        } else if (target === 'global_admin_fee') {
          const n = parseFlexibleNumber(val);
          if (n !== null) globalAdminFeeVal += n;
        } else if (target === 'global_shipping') {
          const n = parseFlexibleNumber(val);
          if (n !== null) globalShippingVal += n;
        } else if (target === 'discount') {
          const n = parseFlexibleNumber(val);
          if (n !== null) discount = n;
        } else if (target === 'copyright_holder') {
          copyrightHolder = val;
        } else {
          const fieldDef = requiredFields.find((f) => f.key === target);
          if (fieldDef && (fieldDef.type === 'number' || fieldDef.type === 'currency')) {
            const n = parseFlexibleNumber(val);
            customFields[target] = n !== null ? n : val;
          } else {
            customFields[target] = val;
          }
        }
      });

      if (!rawTitle) return;
      const upperTitle = rawTitle.toUpperCase();
      if (upperTitle === 'TOTAL KESELURUHAN' || upperTitle === 'GRAND TOTAL' || upperTitle === 'TOTAL TAGIHAN') {
        return;
      }

      let bookId = 0;
      let naskahId: number | undefined = undefined;
      let matchedSource: 'Karya' | 'Naskah' | undefined = undefined;

      if (autoMatchMaster) {
        const lowerTitle = rawTitle.toLowerCase();
        const matchedBook = books.find((b) => b.title.toLowerCase() === lowerTitle);
        if (matchedBook && matchedBook.id) {
          bookId = matchedBook.id;
          matchedSource = 'Karya';
          if (price === 0 && matchedBook.regular_price > 0) {
            price = matchedBook.regular_price;
          }
        } else {
          const matchedNaskah = naskah.find((n) => n.title.toLowerCase() === lowerTitle);
          if (matchedNaskah && matchedNaskah.id) {
            naskahId = matchedNaskah.id;
            matchedSource = 'Naskah';
          }
        }
      }

      let formattedTitle = rawTitle;
      if (selectedService) {
        if (titleFormat === 'service_first') {
          formattedTitle = `${selectedService.name} — ${rawTitle}`;
        } else if (titleFormat === 'book_first') {
          formattedTitle = `${rawTitle} — ${selectedService.name}`;
        }
      }

      const baseRow: ParsedRow = {
        ...customFields,
        id: rowKey,
        rawTitle,
        item_title: formattedTitle,
        quantity: qty,
        price,
        ...(pages !== undefined ? { pages } : {}),
        ...(paperType !== undefined ? { paper_type: paperType } : {}),
        ...(hasShippingCol ? { item_shipping_cost: shippingCost } : {}),
        ...(discount !== defaultDiscount ? { discount } : {}),
        ...(copyrightHolder !== undefined ? { copyright_holder: copyrightHolder } : {}),
        ...(customerNameCol ? { _customerName: customerNameCol } : {}),
        ...(globalPackingVal > 0 ? { _globalPacking: globalPackingVal } : {}),
        ...(globalOtherFeeVal > 0 ? { _globalOtherFee: globalOtherFeeVal } : {}),
        ...(globalAdminFeeVal > 0 ? { _globalAdminFee: globalAdminFeeVal } : {}),
        ...(globalShippingVal > 0 ? { _globalShipping: globalShippingVal } : {}),
        book_id: bookId,
        naskah_id: naskahId,
        service_id: selectedService?.id,
        package_name: selectedService?.name,
        matchedSource,
      };

      const override = rowOverrides[rowKey];
      result.push(override ? { ...baseRow, ...override } : baseRow);
    });

    return result;
  }, [
    rawTable,
    skipFirstRow,
    columnMappings,
    removedRowIds,
    defaultQty,
    defaultPrice,
    defaultDiscount,
    autoMatchMaster,
    books,
    naskah,
    selectedService,
    titleFormat,
    rowOverrides,
  ]);

  const showPagesCol = useMemo(
    () => parsedRows.some((r) => r.pages !== undefined) || columnMappings.includes('pages'),
    [parsedRows, columnMappings]
  );
  const showPaperCol = useMemo(
    () => parsedRows.some((r) => r.paper_type !== undefined) || columnMappings.includes('paper_type'),
    [parsedRows, columnMappings]
  );
  const showShippingCol = useMemo(
    () =>
      parsedRows.some((r) => r.item_shipping_cost !== undefined) ||
      columnMappings.includes('item_shipping_cost') ||
      columnMappings.includes('add_to_shipping'),
    [parsedRows, columnMappings]
  );
  const showDiscountCol = useMemo(
    () =>
      parsedRows.some((r) => (r.discount ?? defaultDiscount) > 0) ||
      columnMappings.includes('discount'),
    [parsedRows, defaultDiscount, columnMappings]
  );
  const customPreviewFields = useMemo(
    () =>
      extraFields.filter(
        (f) =>
          f.key !== 'pages' &&
          f.key !== 'paper_type' &&
          f.key !== 'item_shipping_cost' &&
          (columnMappings.includes(f.key) ||
            parsedRows.some((r) => r[f.key] !== undefined && String(r[f.key]).trim() !== ''))
      ),
    [extraFields, columnMappings, parsedRows]
  );

  const totalGlobalPacking = useMemo(
    () => parsedRows.reduce((sum, r) => sum + (Number(r._globalPacking) || 0), 0),
    [parsedRows]
  );

  const totalGlobalOtherFee = useMemo(
    () => parsedRows.reduce((sum, r) => sum + (Number(r._globalOtherFee) || 0), 0),
    [parsedRows]
  );

  const totalGlobalAdminFee = useMemo(
    () => parsedRows.reduce((sum, r) => sum + (Number(r._globalAdminFee) || 0), 0),
    [parsedRows]
  );

  const totalGlobalShipping = useMemo(
    () => parsedRows.reduce((sum, r) => sum + (Number(r._globalShipping) || 0), 0),
    [parsedRows]
  );

  const batchTotal = useMemo(() => {
    const itemsSum = parsedRows.reduce((sum, r) => {
      const subtotal = r.quantity * r.price;
      const discVal = r.discount ?? defaultDiscount;
      const disc =
        defaultDiscountType === 'percent' ? (subtotal * discVal) / 100 : discVal;
      const shipping = r.item_shipping_cost ?? (Number(extraDefaults.item_shipping_cost) || 0);
      return sum + Math.max(0, subtotal - disc) + shipping;
    }, 0);
    return itemsSum + totalGlobalPacking + totalGlobalOtherFee + totalGlobalAdminFee + totalGlobalShipping;
  }, [parsedRows, defaultDiscount, defaultDiscountType, extraDefaults, totalGlobalPacking, totalGlobalOtherFee, totalGlobalAdminFee, totalGlobalShipping]);

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<any[]>(firstSheet, { header: 1 });

      const lines = rows
        .map((row) => {
          if (!Array.isArray(row)) return '';
          const cells = row.map((c) => (c !== undefined && c !== null ? String(c).trim() : ''));
          if (cells.every((c) => !c)) return '';
          return cells.join('\t');
        })
        .filter((l) => l.length > 0);

      if (lines.length === 0) {
        showToast('File kosong atau tidak ada data yang terbaca.', 'error');
        return;
      }

      setRawText(lines.join('\n'));
      setRemovedRowIds(new Set());
      setRowOverrides({});
      showToast(`${lines.length} baris berhasil dimuat dari file.`, 'success');
    } catch (err) {
      console.error('Failed to parse file:', err);
      showToast('Gagal membaca file. Pastikan format .xlsx, .csv, atau .txt valid.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const detectedCustomerName = useMemo(() => {
    const found = parsedRows.find((r) => typeof r._customerName === 'string' && r._customerName.trim() !== '');
    return found ? String(found._customerName).trim() : undefined;
  }, [parsedRows]);

  const handleDownloadTemplate = async () => {
    try {
      const activeFields = requiredFields.filter((f) => f.key !== 'package_name');
      const templateFields: RequiredFieldDef[] =
        activeFields.length > 0
          ? activeFields
          : [
              { key: 'item_title', label: 'Judul Item', type: 'text' },
              { key: 'quantity', label: 'Jumlah', type: 'number' },
              { key: 'price', label: 'Harga', type: 'currency' },
              { key: 'discount', label: 'Diskon', type: 'currency' },
            ];

      const includeGlobalShipping =
        hasGlobalShipping &&
        !hasItemShippingColumn &&
        !templateFields.some((f) => f.key === 'item_shipping_cost');

      const headers: string[] = [
        'No.',
        ...templateFields.map((f) => {
          const trimmed = f.label.trim();
          const lower = trimmed.toLowerCase();
          if (f.key === 'item_title' && (!trimmed || lower === 'no' || lower === 'no.')) {
            return 'Judul Item';
          }
          return trimmed || f.key;
        }),
        ...(includeGlobalShipping ? ['Ongkos Kirim'] : []),
        'Biaya Lain-lain',
      ];

      const sampleValueForField = (field: RequiredFieldDef, mode: 'paket' | 'satuan'): string | number => {
        const lowerLabel = field.label.toLowerCase();
        if (field.key === 'item_title') {
          return mode === 'paket'
            ? 'Paket Nusantara — Contoh Judul Buku'
            : 'Contoh Cetak Buku Satuan';
        }
        if (field.key === 'quantity') return mode === 'paket' ? 1 : 5;
        if (field.key === 'price') return mode === 'paket' ? 750000 : 35000;
        if (field.key === 'discount') return mode === 'paket' ? 0 : 10000;
        if (field.key === 'pages') return mode === 'paket' ? 150 : 200;
        if (field.key === 'item_shipping_cost') return mode === 'paket' ? 0 : 25000;
        if (field.key === 'copyright_holder') return customerName || 'Nama Penulis';
        if (field.key === 'paper_type' || lowerLabel.includes('ukuran')) {
          return mode === 'paket' ? '14x20 cm' : 'UNESCO (15,5x23)';
        }
        if (lowerLabel.includes('kertas')) return 'Bookpaper 57';
        if (field.type === 'number' || field.type === 'currency') return 0;
        return '-';
      };

      const exampleRowPaket: (string | number)[] = [
        1,
        ...templateFields.map((f) => sampleValueForField(f, 'paket')),
        ...(includeGlobalShipping ? [0] : []),
        0,
      ];
      const exampleRowSatuan: (string | number)[] = [
        2,
        ...templateFields.map((f) => sampleValueForField(f, 'satuan')),
        ...(includeGlobalShipping ? [25000] : []),
        0,
      ];

      const worksheet = XLSX.utils.aoa_to_sheet([headers, exampleRowPaket, exampleRowSatuan]);
      worksheet['!cols'] = headers.map((h, i) => ({
        wch: Math.max(
          h.length + 4,
          String(exampleRowPaket[i] ?? '').length + 4,
          String(exampleRowSatuan[i] ?? '').length + 4,
          12
        ),
      }));

      const guideRows = [
        [`Panduan Pengisian Template Input Massal${profileName ? ` — ${profileName}` : ''}`],
        ['1. Kolom pada sheet "Template Item" otomatis mengikuti kolom dari Profil Invoice yang sedang aktif.'],
        ['2. Untuk harga PAKET (misal Paket Nusantara Rp750.000/paket): isi Jumlah = 1 dan Harga = 750000.'],
        ['3. Untuk harga SATUAN (per pcs): isi Jumlah sesuai jumlah eksemplar/qty dan Harga sesuai harga per pcs.'],
        ['4. Kolom opsional (Diskon, Ongkos Kirim, Biaya Lain-lain) boleh dibiarkan 0 atau dikosongkan.'],
      ];
      const guideSheet = XLSX.utils.aoa_to_sheet(guideRows);
      guideSheet['!cols'] = [{ wch: 96 }];

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Template Item');
      XLSX.utils.book_append_sheet(workbook, guideSheet, 'Panduan');

      const safeProfile = profileName
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      const defaultFileName = safeProfile
        ? `Template_Input_Massal_${safeProfile}.xlsx`
        : 'Template_Input_Massal.xlsx';

      if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
        const { save } = await import('@tauri-apps/plugin-dialog');
        const { invoke } = await import('@tauri-apps/api/core');

        const filePath = await save({
          filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
          defaultPath: defaultFileName,
        });

        if (!filePath) return;

        const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
        const bytes = new Uint8Array(wbout);
        await invoke('write_binary_file', { path: filePath, bytes: Array.from(bytes) });
        showToast(`Template Excel disimpan ke: ${filePath}`, 'success');
      } else {
        XLSX.writeFile(workbook, defaultFileName);
        showToast(
          profileName
            ? `Template Excel profil "${profileName}" berhasil diunduh.`
            : 'Template Excel berhasil diunduh sesuai kolom profil aktif.',
          'success'
        );
      }
    } catch (err) {
      console.error('Failed to download template:', err);
      showToast('Gagal menyimpan template Excel.', 'error');
    }
  };

  const handleSubmit = () => {
    if (parsedRows.length === 0) {
      showToast('Masukkan minimal satu judul item terlebih dahulu.', 'error');
      return;
    }

    const newItems: InvoiceItem[] = parsedRows.map((row) => {
      const {
        id: _id,
        rawTitle: _raw,
        matchedSource: _ms,
        _customerName: _cn,
        _globalPacking: _gp,
        _globalOtherFee: _gof,
        _globalAdminFee: _gaf,
        _globalShipping: _gs,
        ...restRow
      } = row;
      return {
        ...extraDefaults,
        ...restRow,
        service_id: row.service_id,
        book_id: row.book_id,
        ...(row.naskah_id ? { naskah_id: row.naskah_id } : {}),
        ...(row.package_name ? { package_name: row.package_name } : {}),
        item_title: row.item_title,
        quantity: row.quantity,
        price: row.price,
        discount: row.discount ?? defaultDiscount ?? 0,
        discountType: defaultDiscountType,
        ...(row.pages !== undefined ? { pages: row.pages } : {}),
        ...(row.paper_type !== undefined ? { paper_type: row.paper_type } : {}),
        ...(row.item_shipping_cost !== undefined ? { item_shipping_cost: row.item_shipping_cost } : {}),
        ...(row.copyright_holder !== undefined ? { copyright_holder: row.copyright_holder } : {}),
      };
    });

    onAddItems(newItems, {
      detectedCustomerName,
      globalPacking: totalGlobalPacking,
      globalOtherFee: totalGlobalOtherFee,
      globalAdminFee: totalGlobalAdminFee,
      globalShipping: totalGlobalShipping,
    });
    showToast(
      detectedCustomerName
        ? `${newItems.length} item & pelanggan "${detectedCustomerName}" berhasil ditambahkan.`
        : `${newItems.length} item berhasil ditambahkan ke invoice.`,
      'success'
    );

    setRawText('');
    setRowOverrides({});
    setRemovedRowIds(new Set());
    onClose();
  };

  const handleReset = () => {
    setRawText('');
    setSelectedServiceId('');
    setTitleFormat('title_only');
    setDefaultQty(1);
    setDefaultPrice(0);
    setDefaultDiscount(0);
    setDefaultDiscountType('fixed');
    setRowOverrides({});
    setRemovedRowIds(new Set());
    setColumnMappings([]);
    setSkipFirstRow(false);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={profileName ? `📋 Input Item Massal — ${profileName}` : '📋 Input Item Massal (Banyak Judul / Tabel Word & Excel)'}
      width="1140px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', height: '82vh', maxHeight: '82vh' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: '4px' }}>
        {/* Pengaturan Default (Accordion, default collapse) */}
        <div style={{ flexShrink: 0 }}>
          <AccordionSection
            index={0}
            icon="⚙️"
            title="Pengaturan Default (Opsional)"
            expandedSection={expandedSection}
            onToggle={setExpandedSection}
            headerAction={
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '500', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={autoMatchMaster}
                  onChange={(e) => setAutoMatchMaster(e.target.checked)}
                />
                Cocokkan otomatis dengan Master Karya / Naskah
              </label>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {/* Baris 1: Paket, Format, Qty, Harga, Diskon */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end' }}>
              {/* Paket Layanan */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '2 1 240px', minWidth: '200px' }}>
                <label style={{ fontSize: '12px', fontWeight: '500', color: 'var(--text-secondary)' }}>
                  Paket Layanan (Opsional)
                </label>
                <Select
                  fullWidth
                  value={selectedServiceId}
                  onChange={(e) => handleServiceChange(e.target.value)}
                  options={[
                    { value: '', label: '-- Tanpa Paket Layanan (Judul Saja) --' },
                    ...services.map((s) => ({
                      value: String(s.id),
                      label: `${s.name} (${formatPrice(s.price)})`,
                    })),
                  ]}
                  style={{ height: '36px', padding: '6px 32px 6px 10px', fontSize: '13px', borderRadius: '6px' }}
                />
              </div>

              {selectedService && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 150px', minWidth: '140px' }}>
                  <label style={{ fontSize: '12px', fontWeight: '500', color: 'var(--text-secondary)' }}>
                    Format Judul Item
                  </label>
                  <Select
                    fullWidth
                    value={titleFormat}
                    onChange={(e) => setTitleFormat(e.target.value as any)}
                    options={[
                      { value: 'service_first', label: 'Paket — Judul' },
                      { value: 'book_first', label: 'Judul — Paket' },
                      { value: 'title_only', label: 'Judul Saja' },
                    ]}
                    style={{ height: '36px', padding: '6px 32px 6px 10px', fontSize: '13px', borderRadius: '6px' }}
                  />
                </div>
              )}

              {/* Qty Default */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '0 1 100px', minWidth: '85px' }}>
                <label style={{ fontSize: '12px', fontWeight: '500', color: 'var(--text-secondary)' }}>
                  Qty Default
                </label>
                <input
                  type="number"
                  min={1}
                  value={defaultQty}
                  onChange={(e) => setDefaultQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    fontSize: '13px',
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    height: '36px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {/* Harga Default */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 140px', minWidth: '125px' }}>
                <label style={{ fontSize: '12px', fontWeight: '500', color: 'var(--text-secondary)' }}>
                  Harga Default (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatThousand(defaultPrice)}
                  onChange={(e) => setDefaultPrice(parseThousand(e.target.value))}
                  placeholder="0"
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    fontSize: '13px',
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    height: '36px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {/* Diskon Default */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 140px', minWidth: '125px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ fontSize: '12px', fontWeight: '500', color: 'var(--text-secondary)' }}>
                    Diskon Default
                  </label>
                  <div style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: '4px', overflow: 'hidden' }}>
                    <button
                      type="button"
                      onClick={() => setDefaultDiscountType('fixed')}
                      style={{
                        padding: '1px 5px',
                        fontSize: '10px',
                        fontWeight: '600',
                        border: 'none',
                        cursor: 'pointer',
                        background: defaultDiscountType === 'fixed' ? 'var(--accent)' : 'transparent',
                        color: defaultDiscountType === 'fixed' ? '#fff' : 'var(--text-secondary)',
                      }}
                    >
                      Rp
                    </button>
                    <button
                      type="button"
                      onClick={() => setDefaultDiscountType('percent')}
                      style={{
                        padding: '1px 5px',
                        fontSize: '10px',
                        fontWeight: '600',
                        border: 'none',
                        cursor: 'pointer',
                        background: defaultDiscountType === 'percent' ? 'var(--accent)' : 'transparent',
                        color: defaultDiscountType === 'percent' ? '#fff' : 'var(--text-secondary)',
                      }}
                    >
                      %
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  value={defaultDiscountType === 'percent' ? String(defaultDiscount || '') : formatThousand(defaultDiscount)}
                  onChange={(e) => {
                    if (defaultDiscountType === 'percent') {
                      setDefaultDiscount(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)));
                    } else {
                      setDefaultDiscount(parseThousand(e.target.value));
                    }
                  }}
                  placeholder="0"
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    fontSize: '13px',
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    height: '36px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            {/* Baris 2: Field Tambahan Profil Aktif (dibagi rata selebar panel) */}
            {extraFields.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.min(extraFields.length, 4)}, minmax(0, 1fr))`,
                  gap: '10px',
                }}
              >
                {extraFields.map((field) => (
                  <div key={field.key} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '12px', fontWeight: '500', color: 'var(--text-secondary)' }}>
                      {field.label}
                    </label>
                    <input
                      type={field.type === 'number' ? 'number' : 'text'}
                      value={
                        field.type === 'currency'
                          ? formatThousand(extraDefaults[field.key] || 0)
                          : extraDefaults[field.key] ?? ''
                      }
                      onChange={(e) => {
                        const val =
                          field.type === 'currency'
                            ? parseThousand(e.target.value)
                            : field.type === 'number'
                            ? parseFloat(e.target.value) || 0
                            : e.target.value;
                        setExtraDefaults((prev) => ({ ...prev, [field.key]: val }));
                      }}
                      placeholder={field.label}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        fontSize: '13px',
                        background: 'var(--bg-card)',
                        color: 'var(--text-primary)',
                        height: '36px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
            </div>
          </AccordionSection>
        </div>

        {/* Toolbar Sumber Data (Paste / Edit Teks / Template / Impor Excel) */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
            padding: '10px 12px',
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setPasteDraft('');
                setPasteModalMode('paste');
                setShowPasteModal(true);
              }}
              style={{ padding: '6px 12px', fontSize: '12.5px', fontWeight: '600', borderRadius: '6px' }}
            >
              📋 Paste Teks / Tabel
            </button>
            {rawText.trim() && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setPasteDraft(rawText);
                  setPasteModalMode('edit');
                  setShowPasteModal(true);
                }}
                style={{ padding: '6px 12px', fontSize: '12.5px', borderRadius: '6px' }}
              >
                ✏️ Edit Teks
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.txt"
              onChange={handleFileImport}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={handleDownloadTemplate}
              style={{ padding: '6px 12px', fontSize: '12.5px', borderRadius: '6px' }}
            >
              📥 Unduh Template
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => fileInputRef.current?.click()}
              style={{ padding: '6px 12px', fontSize: '12.5px', borderRadius: '6px' }}
            >
              📂 Impor Excel / CSV
            </button>
            {rawText && (
              <button
                type="button"
                onClick={handleReset}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  fontSize: '12px',
                  cursor: 'pointer',
                  padding: '6px 8px',
                }}
              >
                Bersihkan
              </button>
            )}
          </div>
        </div>

        {/* Pemetaan Kolom Otomatis (Accordion, default collapse) */}
        {rawTable.maxCols >= 2 && (
          <div style={{ flexShrink: 0 }}>
            <AccordionSection
              index={1}
              icon="🗂️"
              title={`Pemetaan Kolom (${columnMappings.filter((m) => m && m !== 'ignore').length}/${rawTable.maxCols} kolom aktif)`}
              expandedSection={expandedSection}
              onToggle={setExpandedSection}
              headerAction={
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '500', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={skipFirstRow}
                    onChange={(e) => setSkipFirstRow(e.target.checked)}
                  />
                  Baris pertama adalah Header
                </label>
              }
            >
              <div style={{ display: 'flex', gap: '8px', overflowX: 'auto' }}>
              {Array.from({ length: rawTable.maxCols }, (_, colIdx) => {
                const sampleHeader = rawTable.rows[0]?.[colIdx] || `Kolom ${colIdx + 1}`;
                const sampleValue = rawTable.rows[skipFirstRow ? 1 : 0]?.[colIdx] || '-';
                return (
                  <div
                    key={colIdx}
                    style={{
                      minWidth: '145px',
                      flex: '0 0 auto',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      padding: '6px 8px',
                    }}
                  >
                    <span
                      title={sampleHeader}
                      style={{
                        fontSize: '11px',
                        fontWeight: '600',
                        color: 'var(--text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {skipFirstRow ? sampleHeader : `Kolom ${colIdx + 1}`}
                    </span>
                    <span
                      title={sampleValue}
                      style={{
                        fontSize: '10.5px',
                        color: 'var(--text-secondary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      cth: {sampleValue}
                    </span>
                    <Select
                      fullWidth
                      value={columnMappings[colIdx] || 'ignore'}
                      onChange={(e) => {
                        const nextTarget = e.target.value as ColumnTarget;
                        setColumnMappings((prev) => {
                          const next = [...prev];
                          next[colIdx] = nextTarget;
                          return next;
                        });
                      }}
                      options={columnTargetOptions}
                      style={{
                        height: '30px',
                        padding: '4px 26px 4px 8px',
                        borderRadius: '5px',
                        fontSize: '11.5px',
                        background: columnMappings[colIdx] && columnMappings[colIdx] !== 'ignore' ? 'rgba(59, 130, 246, 0.12)' : 'var(--bg-panel)',
                      }}
                    />
                  </div>
                );
              })}
              </div>
            </AccordionSection>
          </div>
        )}

        {/* Preview Tabel atau Empty State */}
        {parsedRows.length === 0 ? (
          <div
            style={{
              flex: 1,
              minHeight: '180px',
              border: '1px dashed var(--border)',
              borderRadius: '8px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '24px',
              color: 'var(--text-secondary)',
              textAlign: 'center',
            }}
          >
            <span style={{ fontSize: '24px' }}>📋</span>
            <div style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)' }}>
              Belum ada data item
            </div>
            <div style={{ fontSize: '12px', maxWidth: '460px', lineHeight: 1.5 }}>
              Klik <strong>Paste Teks / Tabel</strong> untuk menempel daftar judul dari WhatsApp atau tabel Word/Excel, atau klik <strong>Impor Excel / CSV</strong>.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, minHeight: '220px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-secondary)' }}>
                Preview ({parsedRows.length} item) — Total Estimasi: {formatPrice(batchTotal)}
              </span>
            </div>

            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: '8px',
                overflow: 'auto',
                flex: 1,
                minHeight: '200px',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-panel)', borderBottom: '1px solid var(--border)', textAlign: 'left', position: 'sticky', top: 0, zIndex: 2 }}>
                    <th style={{ padding: '8px 10px', width: '36px' }}>No</th>
                    <th style={{ padding: '8px 10px', minWidth: '300px' }}>Judul Item</th>
                    {showPagesCol && <th style={{ padding: '8px 8px', width: '64px' }}>Hal</th>}
                    {showPaperCol && <th style={{ padding: '8px 8px', width: '110px' }}>Spesifikasi</th>}
                    {customPreviewFields.map((field) => (
                      <th key={field.key} style={{ padding: '8px 8px', minWidth: '90px' }}>{field.label}</th>
                    ))}
                    <th style={{ padding: '8px 8px', width: '64px' }}>Qty</th>
                    <th style={{ padding: '8px 8px', width: '105px' }}>Harga</th>
                    {showDiscountCol && <th style={{ padding: '8px 8px', width: '95px' }}>Diskon</th>}
                    {showShippingCol && <th style={{ padding: '8px 8px', width: '100px' }}>Ongkir</th>}
                    <th style={{ padding: '8px 10px', width: '105px', textAlign: 'right' }}>Subtotal</th>
                    <th style={{ padding: '8px 6px', width: '32px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {parsedRows.map((row, i) => {
                    const gross = row.quantity * row.price;
                    const discVal = row.discount ?? defaultDiscount;
                    const discAmount =
                      defaultDiscountType === 'percent' ? (gross * discVal) / 100 : discVal;
                    const rowSubtotal = Math.max(0, gross - discAmount) + (row.item_shipping_cost || 0);
                    return (
                      <tr key={row.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '6px 10px', color: 'var(--text-secondary)' }}>{i + 1}</td>
                        <td style={{ padding: '6px 10px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <input
                              type="text"
                              value={row.item_title}
                              onChange={(e) =>
                                setRowOverrides((prev) => ({
                                  ...prev,
                                  [row.id]: { ...prev[row.id], item_title: e.target.value },
                                }))
                              }
                              style={{
                                width: '100%',
                                padding: '4px 6px',
                                border: '1px solid var(--border)',
                                borderRadius: '4px',
                                fontSize: '12px',
                                background: 'var(--bg-card)',
                                color: 'var(--text-primary)',
                              }}
                            />
                            {row.matchedSource && (
                              <span
                                title={`Cocok dengan Master ${row.matchedSource}`}
                                style={{
                                  fontSize: '10px',
                                  padding: '2px 5px',
                                  borderRadius: '4px',
                                  background: 'rgba(16, 185, 129, 0.15)',
                                  color: '#10b981',
                                  whiteSpace: 'nowrap',
                                  fontWeight: '600',
                                }}
                              >
                                ✓ {row.matchedSource}
                              </span>
                            )}
                          </div>
                        </td>
                        {showPagesCol && (
                          <td style={{ padding: '6px 8px', color: 'var(--text-secondary)' }}>
                            {row.pages || '-'}
                          </td>
                        )}
                        {showPaperCol && (
                          <td style={{ padding: '6px 8px', color: 'var(--text-secondary)' }}>
                            {row.paper_type || '-'}
                          </td>
                        )}
                        {customPreviewFields.map((field) => (
                          <td key={field.key} style={{ padding: '6px 8px', color: 'var(--text-secondary)' }}>
                            {row[field.key] !== undefined && String(row[field.key]).trim() !== ''
                              ? field.type === 'currency' && typeof row[field.key] === 'number'
                                ? formatPrice(row[field.key])
                                : String(row[field.key])
                              : '-'}
                          </td>
                        ))}
                        <td style={{ padding: '6px 8px' }}>
                          <input
                            type="number"
                            min={1}
                            value={row.quantity}
                            onChange={(e) =>
                              setRowOverrides((prev) => ({
                                ...prev,
                                [row.id]: {
                                  ...prev[row.id],
                                  quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
                                },
                              }))
                            }
                            style={{
                              width: '100%',
                              padding: '4px 6px',
                              border: '1px solid var(--border)',
                              borderRadius: '4px',
                              fontSize: '12px',
                              background: 'var(--bg-card)',
                              color: 'var(--text-primary)',
                              boxSizing: 'border-box',
                            }}
                          />
                        </td>
                        <td style={{ padding: '6px 8px' }}>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={formatThousand(row.price)}
                            onChange={(e) =>
                              setRowOverrides((prev) => ({
                                ...prev,
                                [row.id]: {
                                  ...prev[row.id],
                                  price: parseThousand(e.target.value),
                                },
                              }))
                            }
                            style={{
                              width: '100%',
                              padding: '4px 6px',
                              border: '1px solid var(--border)',
                              borderRadius: '4px',
                              fontSize: '12px',
                              background: 'var(--bg-card)',
                              color: 'var(--text-primary)',
                              boxSizing: 'border-box',
                            }}
                          />
                        </td>
                        {showDiscountCol && (
                          <td style={{ padding: '6px 8px', color: 'var(--text-secondary)' }}>
                            {defaultDiscountType === 'percent'
                              ? `${discVal}%`
                              : formatPrice(discVal)}
                          </td>
                        )}
                        {showShippingCol && (
                          <td style={{ padding: '6px 8px' }}>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={formatThousand(row.item_shipping_cost || 0)}
                              onChange={(e) =>
                                setRowOverrides((prev) => ({
                                  ...prev,
                                  [row.id]: {
                                    ...prev[row.id],
                                    item_shipping_cost: parseThousand(e.target.value),
                                  },
                                }))
                              }
                              style={{
                                width: '100%',
                                padding: '4px 6px',
                                border: '1px solid var(--border)',
                                borderRadius: '4px',
                                fontSize: '12px',
                                background: 'var(--bg-card)',
                                color: 'var(--text-primary)',
                                boxSizing: 'border-box',
                              }}
                            />
                          </td>
                        )}
                        <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: '600' }}>
                          {formatPrice(rowSubtotal)}
                        </td>
                        <td style={{ padding: '6px 6px', textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() =>
                              setRemovedRowIds((prev) => {
                                const next = new Set(prev);
                                next.add(row.id);
                                return next;
                              })
                            }
                            title="Hapus baris"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text-secondary)',
                              cursor: 'pointer',
                              fontSize: '14px',
                            }}
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        </div>

        {/* Footer Actions (Pinned) */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', paddingTop: '10px', borderTop: '1px solid var(--border)', flexShrink: 0 }}>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: '600' }}>
            {parsedRows.length > 0
              ? `${parsedRows.length} item • ${formatPrice(batchTotal)}${
                  totalGlobalPacking > 0 ? ` (Packing: ${formatPrice(totalGlobalPacking)})` : ''
                }${totalGlobalShipping > 0 ? ` (Ongkir Global: ${formatPrice(totalGlobalShipping)})` : ''}${
                  detectedCustomerName ? ` • ${detectedCustomerName}` : ''
                }`
              : 'Belum ada item'}
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
            style={{ padding: '8px 16px', fontSize: '13px', borderRadius: '8px' }}
          >
            Batal
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={parsedRows.length === 0}
            onClick={handleSubmit}
            style={{
              padding: '8px 18px',
              fontSize: '13px',
              fontWeight: '600',
              borderRadius: '8px',
              opacity: parsedRows.length === 0 ? 0.5 : 1,
              cursor: parsedRows.length === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            + Tambahkan {parsedRows.length > 0 ? `${parsedRows.length} ` : ''}Item ke Invoice
          </button>
          </div>
        </div>
      </div>

      {/* Sub-Modal Paste / Edit Teks */}
      <Modal
        open={showPasteModal}
        onClose={() => setShowPasteModal(false)}
        title={pasteModalMode === 'paste' ? '📋 Paste Daftar Judul / Tabel Word & Excel' : '✏️ Edit Teks Sumber'}
        width="720px"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            {pasteModalMode === 'paste'
              ? 'Tekan Ctrl+V untuk menempel langsung di kotak bawah — modal otomatis tertutup dan data langsung diproses.'
              : 'Ubah isi teks di bawah ini, lalu klik Terapkan untuk memperbarui tabel preview.'}
          </span>
          <textarea
            autoFocus
            rows={10}
            value={pasteDraft}
            onChange={(e) => setPasteDraft(e.target.value)}
            onPaste={(e) => {
              if (pasteModalMode === 'paste') {
                const pasted = e.clipboardData.getData('text');
                if (pasted && pasted.trim()) {
                  e.preventDefault();
                  setRawText(pasted);
                  setRemovedRowIds(new Set());
                  setRowOverrides({});
                  setShowPasteModal(false);
                }
              }
            }}
            placeholder={
              'Tempel (Ctrl+V) daftar judul dari WhatsApp atau tabel dari Word / Excel di sini...\nContoh:\n1. Pengantar Ilmu Komunikasi\n2. Metode Penelitian Kualitatif'
            }
            style={{
              width: '100%',
              padding: '10px 12px',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              fontSize: '12.5px',
              fontFamily: 'inherit',
              background: 'var(--bg-panel)',
              color: 'var(--text-primary)',
              resize: 'vertical',
              boxSizing: 'border-box',
              lineHeight: 1.5,
              whiteSpace: 'pre',
              overflowX: 'auto',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowPasteModal(false)}
              style={{ padding: '7px 14px', fontSize: '13px', borderRadius: '8px' }}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setRawText(pasteDraft);
                setRemovedRowIds(new Set());
                setRowOverrides({});
                setShowPasteModal(false);
              }}
              style={{ padding: '7px 16px', fontSize: '13px', fontWeight: '600', borderRadius: '8px' }}
            >
              Terapkan
            </button>
          </div>
        </div>
      </Modal>
    </Modal>
  );
};
