import { Product } from '../types';

export type DuplicateReason = 'name' | 'barcode' | 'both' | 'similar';

export interface DuplicateGroup {
  id: string;
  label: string;
  reason: DuplicateReason;
  matchDetail?: string;
  isExact: boolean;
  items: Product[];
}

export interface DuplicateDetectionResult {
  groups: DuplicateGroup[];
  duplicateProductIds: Set<string>;
  exactGroupsCount: number;
  similarGroupsCount: number;
  exactItemsCount: number;
  similarItemsCount: number;
  productToGroupId: Map<string, string>;
  productToReason: Map<string, DuplicateReason>;
}

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

const VARIANT_WORDS = new Set([
  'pro', 'برو',
  'max', 'ماكس',
  'plus', 'بلس',
  'ultra', 'الترا',
  'mini', 'ميني',
  'lite', 'لايت',
  'fe',
  'se',
  'neo', 'نيو',
  'edge', 'ايدج',
]);

const COPY_TAG_END_PATTERNS = [
  /\s*[\(\[\{]\s*(?:نسخه|نسخة|مكرر|مكرره|مكررة|copy|dup|duplicate|\d{1,2})\s*[\)\]\}]\s*$/gi,
  /\s*[-–—_\/]\s*(?:نسخه|نسخة|مكرر|مكرره|مكررة|copy|dup|duplicate)\s*\d*\s*$/gi,
  /\s+(?:نسخه|نسخة|مكرر|مكرره|مكررة|copy|dup|duplicate)\s*\d*\s*$/gi,
];

export function normalizeDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)));
}

export function stripInvisibleAndMarks(text: string): string {
  return text
    // Zero-width, BOM, directional formatting marks (common in PDF/Excel/CSV copy-paste)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    // Arabic tatweel
    .replace(/\u0640/g, '')
    // Arabic diacritics (tashkeel)
    .replace(/[\u064B-\u065F\u0670]/g, '');
}

export function normalizeArabicLetters(text: string): string {
  return text
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/ی/g, 'ي');
}

/** Normalized barcode for exact duplicate detection (ignores spaces, hyphens, invisible chars, Arabic digits). */
export function normalizeBarcodeKey(barcode: string): string {
  const cleaned = normalizeArabicLetters(
    normalizeDigits(stripInvisibleAndMarks(barcode || ''))
  )
    .toLowerCase()
    .replace(/[\s\-–—_]+/g, '')
    .trim();

  if (!cleaned || cleaned === '-' || cleaned === '—' || cleaned === '0') {
    return '';
  }
  return cleaned;
}

/** Numeric barcode key with leading zeros stripped (only for purely numeric codes >= 5 digits). */
function normalizeBarcodeNoLeadingZeros(normBarcode: string): string {
  if (/^\d{5,}$/.test(normBarcode)) {
    return normBarcode.replace(/^0+/, '') || '0';
  }
  return '';
}

/** Exact-normalized product name (diacritics, digits, punctuation, spaces, invisible chars). */
export function normalizeProductName(name: string): string {
  return normalizeArabicLetters(
    normalizeDigits(stripInvisibleAndMarks(name || ''))
  )
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Loose-normalized name (also strips leading Arabic "ال" from tokens length > 3). */
function normalizeLooseTokens(nameNorm: string): string[] {
  if (!nameNorm) return [];
  return nameNorm
    .split(' ')
    .filter(Boolean)
    .map((tok) => {
      if (tok.startsWith('ال') && tok.length > 4) {
        return tok.slice(2);
      }
      return tok;
    });
}

/** Strips explicit copy/duplicate markers such as "(1)", "نسخة", "Copy", "- مكرر" at the end of a name. */
function stripTrailingCopyMarkers(rawName: string): string {
  let cleaned = normalizeArabicLetters(
    normalizeDigits(stripInvisibleAndMarks(rawName || ''))
  ).toLowerCase();

  let changed = true;
  let iterations = 0;
  while (changed && iterations < 4) {
    changed = false;
    iterations++;
    for (const pattern of COPY_TAG_END_PATTERNS) {
      const next = cleaned.replace(pattern, '').trim();
      if (next !== cleaned && next.length >= 2) {
        cleaned = next;
        changed = true;
      }
    }
  }

  return cleaned
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extracts numeric groups (e.g., "20w" -> "20", "A12" -> "12", "13" -> "13"). */
function extractNumericSignature(normName: string): string {
  const nums = normName.match(/\d+/g);
  if (!nums || nums.length === 0) return '';
  return Array.from(new Set(nums.map((n) => n.replace(/^0+/, '') || '0')))
    .sort()
    .join('|');
}

/** Extracts phone/model variant keywords so "iPhone 13 Pro" isn't confused with "iPhone 13 Pro Max". */
function extractVariantSignature(tokens: string[]): string {
  const mapCanonical = (w: string): string => {
    switch (w) {
      case 'برو': return 'pro';
      case 'ماكس': return 'max';
      case 'بلس': return 'plus';
      case 'الترا': return 'ultra';
      case 'ميني': return 'mini';
      case 'لايت': return 'lite';
      case 'نيو': return 'neo';
      case 'ايدج': return 'edge';
      default: return w;
    }
  };
  const found = tokens.filter((t) => VARIANT_WORDS.has(t)).map(mapCanonical);
  return Array.from(new Set(found)).sort().join('|');
}

function getBigrams(str: string): Map<string, number> {
  const compact = str.replace(/\s+/g, '');
  const map = new Map<string, number>();
  if (compact.length < 2) {
    if (compact.length === 1) map.set(compact, 1);
    return map;
  }
  for (let i = 0; i < compact.length - 1; i++) {
    const bg = compact.slice(i, i + 2);
    map.set(bg, (map.get(bg) || 0) + 1);
  }
  return map;
}

function diceSimilarity(a: string, b: string): number {
  const bgA = getBigrams(a);
  const bgB = getBigrams(b);
  let sizeA = 0;
  let sizeB = 0;
  let intersection = 0;
  bgA.forEach((v) => { sizeA += v; });
  bgB.forEach((v) => { sizeB += v; });
  if (sizeA + sizeB === 0) return 0;
  bgA.forEach((countA, key) => {
    const countB = bgB.get(key) || 0;
    if (countB > 0) intersection += Math.min(countA, countB);
  });
  return (2 * intersection) / (sizeA + sizeB);
}

interface ProductMeta {
  index: number;
  product: Product;
  nameNorm: string;
  nameCopyStripped: string;
  looseTokens: string[];
  looseJoined: string;
  compact: string;
  sortedTokens: string;
  copyCompact: string;
  barcodeNorm: string;
  barcodeNoZeros: string;
  numericSig: string;
  variantSig: string;
}

class UnionFind {
  parent: number[];
  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
  }
  find(x: number): number {
    while (this.parent[x] !== x) {
      this.parent[x] = this.parent[this.parent[x]];
      x = this.parent[x];
    }
    return x;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      if (ra < rb) this.parent[rb] = ra;
      else this.parent[ra] = rb;
    }
  }
}

export function detectDuplicateProducts(products: Product[]): DuplicateDetectionResult {
  const n = products.length;
  const metas: ProductMeta[] = products.map((product, index) => {
    const nameNorm = normalizeProductName(product.name);
    const nameCopyStripped = stripTrailingCopyMarkers(product.name);
    const looseTokens = normalizeLooseTokens(nameCopyStripped || nameNorm);
    const looseJoined = looseTokens.join(' ');
    const compact = normalizeLooseTokens(nameNorm).join('');
    const copyCompact = looseTokens.join('');
    const sortedTokens = [...looseTokens].sort().join(' ');
    const barcodeNorm = normalizeBarcodeKey(product.barcode);
    const barcodeNoZeros = normalizeBarcodeNoLeadingZeros(barcodeNorm);
    const numericSig = extractNumericSignature(nameCopyStripped || nameNorm);
    const variantSig = extractVariantSignature(looseTokens);

    return {
      index,
      product,
      nameNorm,
      nameCopyStripped,
      looseTokens,
      looseJoined,
      compact,
      sortedTokens,
      copyCompact,
      barcodeNorm,
      barcodeNoZeros,
      numericSig,
      variantSig,
    };
  });

  const uf = new UnionFind(n);

  // Track exact/similar evidence per edge/cluster
  const hasExactName = new Set<number>();
  const hasExactBarcode = new Set<number>();
  const similarReasonByIdx = new Map<number, string>();

  const unionBucket = (
    buckets: Map<string, number[]>,
    onGroup: (indices: number[]) => void
  ) => {
    buckets.forEach((indices) => {
      if (indices.length > 1) {
        const first = indices[0];
        for (let i = 1; i < indices.length; i++) {
          uf.union(first, indices[i]);
        }
        onGroup(indices);
      }
    });
  };

  // 1. Exact normalized name
  const byNameNorm = new Map<string, number[]>();
  // 2. Exact normalized barcode
  const byBarcode = new Map<string, number[]>();
  // 3. Barcode ignoring leading zeros (numeric >= 5 digits)
  const byBarcodeNoZeros = new Map<string, number[]>();
  // 4. Compact name (no spaces + Arabic "ال" normalized)
  const byCompact = new Map<string, number[]>();
  // 5. Copy-stripped compact name (e.g. "(1)", "نسخة", "Copy")
  const byCopyCompact = new Map<string, number[]>();
  // 6. Sorted tokens (word-order independent)
  const bySortedTokens = new Map<string, number[]>();
  // Inverted index for token-based similarity matching
  const byToken = new Map<string, number[]>();

  const addToBucket = (map: Map<string, number[]>, key: string, idx: number) => {
    if (!key) return;
    const arr = map.get(key);
    if (arr) arr.push(idx);
    else map.set(key, [idx]);
  };

  for (const m of metas) {
    addToBucket(byNameNorm, m.nameNorm, m.index);
    addToBucket(byBarcode, m.barcodeNorm, m.index);
    addToBucket(byBarcodeNoZeros, m.barcodeNoZeros, m.index);
    addToBucket(byCompact, m.compact, m.index);
    addToBucket(byCopyCompact, m.copyCompact, m.index);
    if (m.looseTokens.length >= 2) {
      addToBucket(bySortedTokens, m.sortedTokens, m.index);
    }
    const uniqueTokens = new Set(m.looseTokens);
    uniqueTokens.forEach((tok) => {
      if (tok.length >= 2) {
        addToBucket(byToken, tok, m.index);
      }
    });
  }

  unionBucket(byNameNorm, (idxs) => idxs.forEach((i) => hasExactName.add(i)));
  unionBucket(byBarcode, (idxs) => idxs.forEach((i) => hasExactBarcode.add(i)));
  unionBucket(byBarcodeNoZeros, (idxs) => idxs.forEach((i) => hasExactBarcode.add(i)));

  unionBucket(byCompact, (idxs) => {
    idxs.forEach((i) => {
      if (!similarReasonByIdx.has(i)) {
        similarReasonByIdx.set(i, 'تطابق بالاسم مع اختلاف المسافات أو "ال" التعريف');
      }
    });
  });

  unionBucket(byCopyCompact, (idxs) => {
    idxs.forEach((i) => {
      if (!similarReasonByIdx.has(i)) {
        similarReasonByIdx.set(i, 'نسخة مكررة أو علامة نسخ مثل (1) / نسخة');
      }
    });
  });

  unionBucket(bySortedTokens, (idxs) => {
    idxs.forEach((i) => {
      if (!similarReasonByIdx.has(i)) {
        similarReasonByIdx.set(i, 'تطابق بالاسم مع اختلاف ترتيب الكلمات');
      }
    });
  });

  // 7. Token containment & fuzzy Dice similarity (only pairs sharing at least one meaningful token)
  const visitedPairs = new Set<number>();
  byToken.forEach((idxs) => {
    // Skip super common stop-like tokens present in too many products to keep runtime tiny
    if (idxs.length < 2 || idxs.length > 250) return;
    for (let x = 0; x < idxs.length; x++) {
      const i = idxs[x];
      const a = metas[i];
      if (!a.copyCompact || a.copyCompact.length < 4) continue;

      for (let y = x + 1; y < idxs.length; y++) {
        const j = idxs[y];
        const pairKey = i < j ? i * 100000 + j : j * 100000 + i;
        if (visitedPairs.has(pairKey)) continue;
        visitedPairs.add(pairKey);

        if (uf.find(i) === uf.find(j)) continue;

        const b = metas[j];
        if (!b.copyCompact || b.copyCompact.length < 4) continue;

        // Avoid false positives across different model numbers or phone variants
        if (a.numericSig !== b.numericSig) continue;
        if (a.variantSig !== b.variantSig) continue;

        // Check token subset/overlap similarity (e.g., "شاشة ايفون 13" vs "شاشة ايفون 13 اصلية")
        const setA = new Set(a.looseTokens);
        const setB = new Set(b.looseTokens);
        let sharedTokens = 0;
        setA.forEach((t) => {
          if (setB.has(t)) sharedTokens++;
        });
        const minTokens = Math.min(setA.size, setB.size);
        const maxTokens = Math.max(setA.size, setB.size);
        const tokenOverlapRatio = minTokens > 0 ? sharedTokens / minTokens : 0;
        const lengthRatio =
          Math.min(a.copyCompact.length, b.copyCompact.length) /
          Math.max(a.copyCompact.length, b.copyCompact.length);

        const isSubsetMatch =
          minTokens >= 2 &&
          tokenOverlapRatio === 1 &&
          maxTokens - minTokens <= 2 &&
          lengthRatio >= 0.55;

        const sim = diceSimilarity(a.copyCompact, b.copyCompact);
        const isFuzzyMatch = sim >= 0.8 && lengthRatio >= 0.72 && sharedTokens >= 1;

        if (isSubsetMatch || isFuzzyMatch) {
          uf.union(i, j);
          const detail = isSubsetMatch
            ? 'تشابه قوي (كلمات إضافية بسيطة في أحد الاسمين)'
            : 'تشابه كبير في الاسم (خطأ إملائي أو OCR محتمل)';
          if (!similarReasonByIdx.has(i)) similarReasonByIdx.set(i, detail);
          if (!similarReasonByIdx.has(j)) similarReasonByIdx.set(j, detail);
        }
      }
    }
  });

  // Build final unified clusters
  const clusters = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = uf.find(i);
    const list = clusters.get(root);
    if (list) list.push(i);
    else clusters.set(root, [i]);
  }

  const groups: DuplicateGroup[] = [];
  const duplicateProductIds = new Set<string>();
  const productToGroupId = new Map<string, string>();
  const productToReason = new Map<string, DuplicateReason>();
  let exactGroupsCount = 0;
  let similarGroupsCount = 0;
  let exactItemsCount = 0;
  let similarItemsCount = 0;

  clusters.forEach((idxs, root) => {
    if (idxs.length <= 1) return;

    // Determine exactness within this cluster accurately by checking keys inside the cluster
    let clusterHasExactName = false;
    let clusterHasExactBarcode = false;
    const seenNames = new Set<string>();
    const seenBarcodes = new Set<string>();

    for (const i of idxs) {
      const m = metas[i];
      if (m.nameNorm) {
        if (seenNames.has(m.nameNorm)) clusterHasExactName = true;
        seenNames.add(m.nameNorm);
      }
      const bKey = m.barcodeNoZeros || m.barcodeNorm;
      if (bKey) {
        if (seenBarcodes.has(bKey)) clusterHasExactBarcode = true;
        seenBarcodes.add(bKey);
      }
    }

    let reason: DuplicateReason;
    let matchDetail: string | undefined;
    let isExact = true;

    if (clusterHasExactName && clusterHasExactBarcode) {
      reason = 'both';
    } else if (clusterHasExactBarcode) {
      reason = 'barcode';
    } else if (clusterHasExactName) {
      reason = 'name';
    } else {
      reason = 'similar';
      isExact = false;
      matchDetail =
        idxs.map((i) => similarReasonByIdx.get(i)).find(Boolean) ||
        'تشابه كبير في الاسم';
    }

    const items = idxs.map((i) => products[i]);
    const groupId = `dup-group-${root}-${items[0].id}`;
    const label =
      reason === 'barcode'
        ? `باركود: ${items[0].barcode}`
        : items[0].name;

    groups.push({
      id: groupId,
      label,
      reason,
      matchDetail,
      isExact,
      items,
    });

    if (isExact) {
      exactGroupsCount++;
      exactItemsCount += items.length;
    } else {
      similarGroupsCount++;
      similarItemsCount += items.length;
    }

    items.forEach((item) => {
      duplicateProductIds.add(item.id);
      productToGroupId.set(item.id, groupId);
      productToReason.set(item.id, reason);
    });
  });

  // Sort exact duplicates first, then by group size descending
  groups.sort((a, b) => {
    if (a.isExact !== b.isExact) return a.isExact ? -1 : 1;
    return b.items.length - a.items.length;
  });

  return {
    groups,
    duplicateProductIds,
    exactGroupsCount,
    similarGroupsCount,
    exactItemsCount,
    similarItemsCount,
    productToGroupId,
    productToReason,
  };
}
