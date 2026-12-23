// CSVデータを非同期で取得し、マッピングテーブルを適用して結果を返す関数
async function loadCSV() {
  try {
    const response2 = await fetch(csvURL2);
    if (!response2.ok) {
      throw new Error('Network response was not ok');
    }
    const csvData2 = await response2.text();
    const mappingTable = parseMappingTable(csvData2);

    const response1 = await fetch(csvURL1);
    if (!response1.ok) {
      throw new Error('Network response was not ok');
    }
    const csvData1 = await response1.text();
    const records = parseCSV(csvData1);
    const result = applyMapping(records, mappingTable);

    return result;
  } catch (error) {
    console.log(error);
    throw error;
  }
}

// CSVデータを取得してパースする関数
function getCSVData(url) {
  return fetch(url)
    .then(response => {
      if (!response.ok) {
        throw new Error('Network response was not ok');
      }
      return response.text();
    })
    .then(csvData => {
      return parseCSV(csvData);
    })
    .catch(error => {
      console.log(error);
      throw error;
    });
}

// CSVデータをパースする関数
function parseCSV(csvData) {
  const lines = csvData.split("\n");
  const result = [];

  for (let i = 1; i < lines.length; i++) {
    const fields = lines[i].split(",");
    const record = [];
    let field = "";

    for (let j = 0; j < fields.length; j++) {
      field += fields[j].trim();

      if (field.charAt(0) === '"' && field.charAt(field.length - 1) === '"') {
        field = field.substr(1, field.length - 2);
      }

      if ((field.match(/"/g) || []).length % 2 === 0) {
        record.push(field);
        field = "";
      } else {
        field += ",";
      }
    }

    if (fields.length === 1) {
      break;
    }
    result.push(record);
  }

  return result;
}

// マッピングテーブルをパースする関数
function parseMappingTable(csvData) {
  const lines = csvData.replace(/\r/g, '').split("\n");
  const mappingTable = {};

  for (let i = 1; i < lines.length; i++) {
    const fields = lines[i].split(",");
    const key = fields[0].trim();
    const value = fields[1];
    if (fields.length === 1) {
      break;
    }
    mappingTable[key] = value;
  }
  return mappingTable;
}

function findUnknownCategories(text, mappingTable) {
  const separator = /[・･、，,]/;
  const separatorOrSpace = /[・･、，,\s]/;
  const leadingSeparators = /^[・･、，,\s]+/;
  const keys = Object.keys(mappingTable).filter(key => key).sort((a, b) => b.length - a.length);
  const unknown = new Set();

  let rest = text.replace(leadingSeparators, '');
  while (rest) {
    const key = keys.find(name => rest.startsWith(name) &&
      (rest.length === name.length || separatorOrSpace.test(rest[name.length])));
    const token = key || rest.split(separator)[0].trim();
    if (!key) {
      unknown.add(token);
    }
    rest = rest.slice(token.length).replace(leadingSeparators, '');
  }

  return [...unknown];
}

// レコードにマッピングテーブルを適用する関数
function applyMapping(data, mappingTable) {
  const result = [];

  for (let i = 0; i < data.length; i++) {
    const record = data[i];
    const filteringField = record[4];

    let matchedValue = "-";
    for (const key in mappingTable) {
      if (filteringField.includes(key)) {
        matchedValue = matchedValue === "-" ? mappingTable[key] : matchedValue + '・' + mappingTable[key];
      }
    }

    findUnknownCategories(filteringField, mappingTable).forEach(name => {
      matchedValue = matchedValue === "-" ? name : matchedValue + '・' + name;
    });

    record.push(matchedValue);
    result.push(record);
  }

  return result;
}


function createCategoryLabel(shortName, text) {
  const label = document.createElement('span');
  label.className = 'cat';
  label.dataset.cat = shortName;
  label.textContent = text;
  return label;
}

function splitCategories(category2) {
  return [...new Set(category2.split('・'))];
}

// CSVデータを非同期で取得し、リストに表示する関数
async function displayCSVData() {
  const list = document.getElementById('csvList');
  const status = document.getElementById('listStatus');
  const resultCount = document.getElementById('resultCount');
  const searchBox = document.getElementById('searchBox');
  const categoryFilter = document.getElementById('categoryFilter');
  let selectedCategory = '';

  let data;
  try {
    data = await loadCSV();
  } catch (error) {
    status.textContent = 'データの取得に失敗しました。通信環境を確認して、もう一度お試しください。';
    const retryButton = document.createElement('button');
    retryButton.type = 'button';
    retryButton.className = 'btn';
    retryButton.textContent = '再読み込み';
    retryButton.addEventListener('click', () => storeAndReloadPage('page1'));
    status.append(document.createElement('br'), retryButton);
    return;
  }

  function filterList() {
    const searchKeyword = searchBox.value.trim().toLowerCase();
    const matched = data.filter(record => {
      const category2 = record[8];
      const matchesKeyword = [record[2], record[3], record[4], record[6], category2]
        .some(value => value.toLowerCase().includes(searchKeyword));
      return matchesKeyword && (!selectedCategory || splitCategories(category2).includes(selectedCategory));
    });

    list.replaceChildren(...matched.map(createListItem));
    resultCount.textContent = matched.length + '件';
    status.hidden = matched.length > 0;
    status.textContent = '該当する品目がありません。別の言葉や、ひらがなでも検索してみてください。';
  }

  const counts = new Map();
  data.forEach(record => splitCategories(record[8]).forEach(category => {
    if (category !== '-') {
      counts.set(category, (counts.get(category) || 0) + 1);
    }
  }));
  const categories = ['', ...[...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a))];
  categories.forEach(category => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = category || 'すべて';
    chip.setAttribute('aria-pressed', category === selectedCategory);
    chip.addEventListener('click', () => {
      selectedCategory = category;
      categoryFilter.querySelectorAll('.chip').forEach(other => other.setAttribute('aria-pressed', other === chip));
      filterList();
      window.scrollTo(0, 0);
    });
    categoryFilter.appendChild(chip);
  });

  searchBox.addEventListener('input', () => {
    filterList();
    window.scrollTo(0, 0);
  });
  filterList(); // 初期表示時にフィルタリングせずに全て表示
}

function createListItem(record) {
  const listItem = document.createElement('li');
  listItem.className = 'checker';

  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'item-row';

  const nameElement = document.createElement('span');
  nameElement.className = 'item-name';
  nameElement.textContent = record[2];

  const infoContainer = document.createElement('span');
  infoContainer.className = 'info-container';
  splitCategories(record[8]).forEach(category => {
    infoContainer.appendChild(createCategoryLabel(category, category));
  });

  const conditionElement = document.createElement('span');
  conditionElement.className = 'condition';
  conditionElement.textContent = record[6];
  infoContainer.appendChild(conditionElement);

  row.append(nameElement, infoContainer);
  row.addEventListener('click', () => showModal(record));
  listItem.appendChild(row);
  return listItem;
}

// モーダルを表示する関数
function showModal(values) {
  const modal = document.getElementById('modal');
  const modalContent = document.getElementById('modalContent');
  const closeButton = document.getElementById('closeModal');
  const previousFocus = document.activeElement;

  // モーダル内容を作成
  const nameElement = document.createElement('h2');
  nameElement.id = 'modalName';
  nameElement.textContent = values[2];

  const shortNames = splitCategories(values[8]);
  const categoryElement = createCategoryLabel(shortNames.length === 1 ? shortNames[0] : '', values[4]);

  modalContent.replaceChildren(nameElement, categoryElement);
  if (values[6]) {
    const descriptionElement = document.createElement('p');
    descriptionElement.textContent = values[6];
    modalContent.appendChild(descriptionElement);
  }

  function close() {
    modal.classList.remove('open');
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKeydown);
    previousFocus.focus();
  }

  function onKeydown(event) {
    if (event.key === 'Escape') {
      close();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      closeButton.focus();
    }
  }

  closeButton.onclick = close;
  modal.onclick = (event) => {
    if (event.target === modal) {
      close();
    }
  };
  document.addEventListener('keydown', onKeydown);

  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
  closeButton.focus();
}
