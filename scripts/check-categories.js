const fs = require('fs');
const path = require('path');
const vm = require('vm');

const GOMI_URL = 'https://echizencity.github.io/opendata/gomijp.csv';
const SYUSYUBI_URL = 'https://echizencity.github.io/opendata/gomisyusyubi.csv';

const ROOT = path.join(__dirname, '..');
const MAX_EXAMPLES = 10;

const app = vm.createContext({ console });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/page1.js'), 'utf8'), app);

function readLocal(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/^\uFEFF/, '');
}

async function download(url) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) {
        throw new Error('HTTP ' + response.status);
      }
      return (await response.text()).replace(/^\uFEFF/, '');
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }
  }
  throw new Error(url + ' を取得できませんでした: ' + lastError.message);
}

function headerOf(csv) {
  return csv.split('\n')[0].replace(/\r/g, '').split(',').map(name => name.trim());
}

function code(text) {
  return '`' + text.replace(/[`\r\n]/g, ' ') + '`';
}

function checkCategories(gomiCsv, mappingCsv) {
  const header = headerOf(gomiCsv);
  const expected = { 2: '物品名', 3: 'キーワード', 4: '区分', 6: '条件' };
  const moved = Object.keys(expected).filter(index => header[index] !== expected[index]);
  if (moved.length > 0) {
    return ['## 分別表の列が変わっています\n\nアプリは列の位置でデータを読んでいるため、`js/page1.js` と `js/page3.js` の修正が必要です。\n\n' +
      moved.map(index => '- ' + (Number(index) + 1) + '列目: ' + code(expected[index]) + ' のはずが ' + code(header[index] || '（なし）')).join('\n')];
  }

  const sections = [];
  const mappingTable = app.parseMappingTable(mappingCsv);
  const records = app.parseCSV(gomiCsv);
  const lineCount = gomiCsv.split('\n').filter(line => line.trim()).length - 1;
  if (records.length === 0 || records.length !== lineCount) {
    sections.push('## 分別表を最後まで読み込めていません\n\n' +
      lineCount + '行のうち' + records.length + '行しか読み込めていません。空行や改行を含む項目がないか確認してください。');
  }

  const unknown = new Map();
  const add = (name, item) => unknown.set(name, [...(unknown.get(name) || []), item]);
  records.forEach(record => {
    const text = record[4] || '';
    if (!text.trim()) {
      add('（区分が空欄）', record[2] || '');
    }
    app.findUnknownCategories(text, mappingTable).forEach(name => add(name, record[2]));
  });
  if (unknown.size > 0) {
    sections.push('## 未登録の区分があります\n\n' +
      '`csv/gomikubunryaku.csv` に「区分,略区分」の行を追加してください。色を付ける場合は `css/common.css` の `.cat[data-cat=...]` にも追加します。\n\n' +
      [...unknown].map(([name, items]) => '- ' + code(name) + '（' + items.length + '件）: ' +
        items.slice(0, MAX_EXAMPLES).map(code).join('、') + (items.length > MAX_EXAMPLES ? ' ほか' : '')).join('\n'));
  }

  const unused = Object.keys(mappingTable).filter(key => !records.some(record => (record[4] || '').includes(key)));
  if (unused.length > 0) {
    sections.push('## 使われなくなった区分があります\n\n' +
      '名称が変わったか、廃止された可能性があります。不要なら `csv/gomikubunryaku.csv` から削除してください。\n\n' +
      unused.map(name => '- ' + code(name)).join('\n'));
  }
  return sections;
}

function checkSyusyubi(syusyubiCsv, renameCsv) {
  const header = headerOf(syusyubiCsv);
  const keywordIndex = header.indexOf('キーワード');
  if (header[2] !== '地区名' || keywordIndex < 5) {
    return ['## 収集日データの列が変わっています\n\n`js/page2.js` の確認が必要です。現在の列: ' + header.map(code).join('、')];
  }

  const columns = header.slice(4, keywordIndex);
  const names = renameCsv.split('\n').slice(1).map(line => line.split(',')[0].trim()).filter(name => name);
  const added = columns.filter(name => !names.includes(name));
  const missing = names.filter(name => !columns.includes(name));
  if (added.length === 0 && missing.length === 0) {
    return [];
  }
  return ['## 収集日データのごみの種類が変わっています\n\n`csv/gomisyusyubi_rename.csv` を修正してください。\n\n' +
    [...added.map(name => '- 未登録: ' + code(name)), ...missing.map(name => '- データにない: ' + code(name))].join('\n')];
}

async function main() {
  const [gomiCsv, syusyubiCsv] = await Promise.all([download(GOMI_URL), download(SYUSYUBI_URL)]);
  const sections = [
    ...checkCategories(gomiCsv, readLocal('csv/gomikubunryaku.csv')),
    ...checkSyusyubi(syusyubiCsv, readLocal('csv/gomisyusyubi_rename.csv'))
  ];
  const report = sections.join('\n\n');

  if (process.argv[2]) {
    fs.writeFileSync(process.argv[2], report);
  }
  console.log(report || 'ずれはありませんでした。');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
