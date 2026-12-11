// عملات صنّفتها جهات منشورة متوافقة مع الشريعة. جُمعت يوم 11 ديسمبر 2026.
// التطبيق لا يصدر حكمًا شرعيًا: أي عملة تُضاف هنا لاحقًا تدخل «مصدر خارجي» حتى يعتمدها المستخدم.

// العملات التي اعتمدها المستخدم بنفسه يوم 11 ديسمبر 2026.
const HALAL_APPROVED = ['BTC', 'ETH', 'XRP', 'LTC', 'BCH', 'SOL', 'ADA', 'LINK', 'UNI', 'POL', 'AVAX', 'DOT', 'ATOM', 'WLD', 'XLM', 'BNB'];

const HALAL_SRC = {
  sc: ['هيئة الأوراق المالية الماليزية', 'https://www.sc.com.my/digital-assets'],
  se: ['Binance Sharia Earn بشهادة Amanie Advisors', 'https://gulfnews.com/your-money/cryptocurrency/binance-enters-islamic-finance-with-new-sharia-compliant-crypto-product-1.500193957'],
};

// sc: تاريخ قرار المجلس الاستشاري الشرعي في الهيئة. se: ضمن عملات منتج Sharia Earn.
const HALAL = {
  BTC: { name: 'Bitcoin', sc: '20 يوليو 2020' },
  ETH: { name: 'Ethereum', sc: '20 يوليو 2020', se: true },
  XRP: { name: 'XRP', sc: '20 يوليو 2020' },
  LTC: { name: 'Litecoin', sc: '20 يوليو 2020' },
  BCH: { name: 'Bitcoin Cash', sc: '23 أغسطس 2021' },
  SOL: { name: 'Solana', sc: '12 يناير 2023', se: true },
  ADA: { name: 'Cardano', sc: '12 يناير 2023' },
  LINK: { name: 'Chainlink', sc: '9 فبراير 2023' },
  UNI: { name: 'Uniswap', sc: '9 فبراير 2023' },
  POL: { name: 'Polygon', sc: '10 أغسطس 2023', note: 'صدر القرار باسمها السابق MATIC، أما Cryptoummah فيصنف POL «مشبوهة» (66.6)' },
  AVAX: { name: 'Avalanche', sc: '10 أغسطس 2023' },
  DOT: { name: 'Polkadot', sc: '16 مايو 2024' },
  ATOM: { name: 'Cosmos', sc: '16 مايو 2024' },
  WLD: { name: 'Worldcoin', sc: '11 يونيو 2024' },
  XLM: { name: 'Stellar', sc: '10 ديسمبر 2024' },
  BNB: { name: 'BNB', se: true, note: 'ليست في القائمة الماليزية' },
};

function halalNote(s) {
  const c = HALAL[s];
  if (!c) return '';
  const link = ([name, url]) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`;
  const cu = c.cu && `<a href="https://cryptoummah.com/coin-audit/${c.cu[1]}" target="_blank" rel="noopener">Cryptoummah</a> · حلال ${c.cu[0]} <span class="muted">(موقع تجاري)</span>`;
  return [c.sc && `${link(HALAL_SRC.sc)} · ${c.sc}`, c.se && link(HALAL_SRC.se), cu, c.note].filter(Boolean).join('<br>');
}
