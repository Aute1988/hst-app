import fs from 'node:fs';

const edits = [
  ['src/screens/MarginScreen.tsx', [
    ["import { QUOTES, STOCK_CODES } from '../data/quotes';", "import { ALL_QUOTES, ALL_STOCK_CODES } from '../data/quotes';"],
    ['return STOCK_CODES.map((code) => {', 'return ALL_STOCK_CODES.map((code) => {'],
    ['const q = QUOTES[row.code];', 'const q = ALL_QUOTES[row.code];'],
  ]],
  ['src/screens/BlockTradeScreen.tsx', [
    ["import { QUOTES, STOCK_CODES } from '../data/quotes';", "import { ALL_QUOTES, ALL_STOCK_CODES } from '../data/quotes';"],
    ['return STOCK_CODES.map((k) => {', 'return ALL_STOCK_CODES.map((k) => {'],
    ['const q = QUOTES[x.code];', 'const q = ALL_QUOTES[x.code];'],
  ]],
  ['src/screens/PrePostMarketScreen.tsx', [
    ["import { STOCKS_BY_MKT, QUOTES } from '../data/quotes';", "import { STOCKS_BY_MKT, ALL_QUOTES } from '../data/quotes';"],
    ['for (const c of STOCKS_BY_MKT.US) prices[c] = QUOTES[c]?.p ?? 0;', 'for (const c of STOCKS_BY_MKT.US) prices[c] = ALL_QUOTES[c]?.p ?? 0;'],
    ['const q = QUOTES[row.code];', 'const q = ALL_QUOTES[row.code];'],
  ]],
  ['src/screens/AdrScreen.tsx', [
    ["import { STOCKS_BY_MKT, QUOTES } from '../data/quotes';", "import { STOCKS_BY_MKT, ALL_QUOTES } from '../data/quotes';"],
    ['for (const c of STOCKS_BY_MKT.HK) prices[c] = QUOTES[c]?.p ?? 0;', 'for (const c of STOCKS_BY_MKT.HK) prices[c] = ALL_QUOTES[c]?.p ?? 0;'],
    ['const q = QUOTES[row.code];', 'const q = ALL_QUOTES[row.code];'],
  ]],
  ['src/screens/CcassScreen.tsx', [
    ["import { STOCKS_BY_MKT, QUOTES } from '../data/quotes';", "import { STOCKS_BY_MKT, ALL_QUOTES } from '../data/quotes';"],
    ['options={hkCodes.map((c) => ({ label: QUOTES[c]?.name ?? c, value: c }))}', 'options={hkCodes.map((c) => ({ label: ALL_QUOTES[c]?.name ?? c, value: c }))}'],
  ]],
  ['src/screens/MyFundsScreen.tsx', [
    ["import { QUOTES } from '../data/quotes';", "import { ALL_QUOTES } from '../data/quotes';"],
    ['const q = QUOTES[h.code];', 'const q = ALL_QUOTES[h.code];'],
  ]],
  ['src/screens/FundFlowScreen.tsx', [
    ["import { QUOTES } from '../data/quotes';", "import { ALL_QUOTES } from '../data/quotes';"],
    ['const q = QUOTES[it.code];', 'const q = ALL_QUOTES[it.code];'],
  ]],
  ['src/screens/TradeScreen.tsx', [
    ["import { QUOTES, MARKET_RULES, findQuote } from '../data/quotes';", "import { ALL_QUOTES, MARKET_RULES, findQuote } from '../data/quotes';"],
    ['const picked = QUOTES[c];', 'const picked = ALL_QUOTES[c];'],
  ]],
  ['src/screens/LandscapeScreen.tsx', [
    ["import { STOCK_CODES, findQuote } from '../data/quotes';", "import { ALL_STOCK_CODES, findQuote } from '../data/quotes';"],
    ['return list.length ? list : STOCK_CODES;', 'return list.length ? list : ALL_STOCK_CODES;'],
  ]],
  ['src/screens/WarrantCenterScreen.tsx', [
    ["import { QUOTES } from '../data/quotes';", "import { ALL_QUOTES } from '../data/quotes';"],
    ['const basePrice = QUOTES[underlying]?.p ?? 0;', 'const basePrice = ALL_QUOTES[underlying]?.p ?? 0;'],
  ]],
  ['src/screens/OptionBoardScreen.tsx', [
    ["import { QUOTES } from '../data/quotes';", "import { ALL_QUOTES } from '../data/quotes';"],
    ['for (const c of OPTION_UNDERLYINGS) prices[c] = QUOTES[c]?.p ?? 0;', 'for (const c of OPTION_UNDERLYINGS) prices[c] = ALL_QUOTES[c]?.p ?? 0;'],
  ]],
  ['src/screens/ArticleScreen.tsx', [
    ["import { QUOTES } from '../data/quotes';", "import { ALL_QUOTES } from '../data/quotes';"],
    ['const q = QUOTES[RELATED];', 'const q = ALL_QUOTES[RELATED];'],
  ]],
];

for (const [f, list] of edits) {
  let s = fs.readFileSync(f, 'utf8');
  let n = 0;
  for (const [a, b] of list) {
    if (s.includes(a)) { s = s.split(a).join(b); n++; }
    else console.log('  WARN 未匹配[' + f + ']: ' + a.slice(0, 70));
  }
  fs.writeFileSync(f, s);
  console.log(f + ' → ' + n + '/' + list.length);
}
