/**
 * 履歴書ファイル(Excel)の作成
 *
 * テンプレート(静的リソース Resume。シート「履歴書」)に履歴書の情報(ResumeController.getExportData の結果)を
 * 書き込み、Base64文字列で返す。Excelの操作は静的リソース XlsxPopulate(xlsx-populate)を使う(勤務表ファイルと同じ方式)。
 * 現在は基本情報・日本語能力・技術情報(技術経験)・業務履歴(履歴詳細)を書き込む。
 *
 * 業務履歴はテンプレートの1行(28行目)に1件ずつ書き込み、2件目以降は書式(スタイル・結合・行の高さ)を下の行に複製する。
 * xlsx-populate には行の書式の複製がないため、セルのスタイルIDと結合範囲は内部の値を使って複製する。
 */
import { loadScript } from 'lightning/platformResourceLoader';
import XLSX_POPULATE from '@salesforce/resourceUrl/XlsxPopulate';
import RESUME_TEMPLATE from '@salesforce/resourceUrl/Resume';

export async function createResumeFile(component, data) {
  await loadScript(component, XLSX_POPULATE);
  const response = await fetch(RESUME_TEMPLATE);
  if (!response.ok) {
    throw new Error('履歴書のテンプレートを取得できませんでした。');
  }
  const workbook = await window.XlsxPopulate.fromDataAsync(await response.arrayBuffer());
  const sheet = workbook.sheet(0);
  writeResume(sheet, data);
  // 開いたときにシート「履歴書」のセルA1を選択した状態にする
  workbook.activeSheet(sheet);
  sheet.activeCell('A1');
  return workbook.outputAsync({ type: 'base64' });
}

// 書式を複製する列の範囲(A～AN列)
const LAST_COLUMN = 40;

// 業務履歴(1件1行)・作業範囲の列(見出しの表示名と一致する選択肢に●を付ける)
const DETAIL_ROW = 28;
const WORK_RANGE_HEADER_ROW = 27;
// 備考欄(アピールポイント。F～AL列を結合した1行)
const APPEAL_POINT_ROW = 10;
const WORK_RANGE_COLUMNS = ['AD', 'AE', 'AF', 'AG', 'AH', 'AI', 'AJ', 'AK', 'AL'];
// 「スキルなど」に書き込む項目(言語・ツール1～6)
// 見出しの下に入力のある項目を1行ずつ並べる(入力がない見出しは出さない)
const SKILL_GROUPS = [
  {
    title: '【言語・ツール】',
    fields: [
      'LanguageTool1__c',
      'LanguageTool2__c',
      'LanguageTool3__c',
      'LanguageTool4__c',
      'LanguageTool5__c',
      'LanguageTool6__c'
    ]
  }
];
// 上寄せにする列(プロジェクト名称・OS/DB・スキルなど)
const TOP_ALIGNED_COLUMNS = ['J', 'U', 'X'];
// 印刷範囲(最終行は業務履歴の件数に合わせる)
const PRINT_AREA_COLUMNS = ['A', 'AM'];

// 行の高さの計算(業務履歴の文字はすべて9pt)
// Excelは結合セルの内容で行の高さを自動調整しないため、文字数・改行と列幅から必要な行数を見積もって高さを設定する。
// 列幅の単位は標準フォント(12pt)の数字1文字分で、9ptの半角は約0.75、全角は約1.5になる
const HALF_CHAR_WIDTH = 0.75;
const FULL_CHAR_WIDTH = 1.5;
// セルの左右の余白(列幅の単位)
const CELL_PADDING_WIDTH = 0.5;
// 1行の高さ・上下の余白(pt)
const LINE_HEIGHT = 12;
const ROW_PADDING_HEIGHT = 4;

export function writeResume(sheet, data) {
  writeContactInfo(sheet, data.contactInfo ?? {});
  writeJapanese(sheet, data.education ?? {});
  writeSkills(sheet, data.skill?.sections ?? []);
  writeDetails(sheet, data.details ?? [], data.workRangeOptions ?? []);
}

// 技術情報(技術経験画面で入力。分類ごとの欄に、名称と経験(◎〇△×)を入力した順に書き込む)
// 各欄は「名称(結合セル)・経験(1列)」の列が並び、1列は14～25行目の12件。列を上から埋めて、次の列へ進む
// 欄に入りきらない分は出力しない。凡例は入力画面の選択肢(◎〇△×)に合わせて書き換える
const SKILL_LEGEND = '（ ◎実務経験あり、精通している 〇実務経験あり、出来る △実務経験なし、知識あり ×経験なし ）';
const SKILL_FIRST_ROW = 14;
const SKILL_ROW_COUNT = 12;
// テンプレートの並び：OS(D～H)・データベース(I～M)・開発言語＆ツール(N～AB。3列)・Salesforce(AC～AL。2列)
const SKILL_AREAS = {
  os: [{ nameColumn: 'D', levelColumn: 'H' }],
  database: [{ nameColumn: 'I', levelColumn: 'M' }],
  language: [
    { nameColumn: 'N', levelColumn: 'R' },
    { nameColumn: 'S', levelColumn: 'W' },
    { nameColumn: 'X', levelColumn: 'AB' }
  ],
  other: [
    { nameColumn: 'AC', levelColumn: 'AG' },
    { nameColumn: 'AH', levelColumn: 'AL' }
  ]
};

function writeSkills(sheet, sections) {
  sheet.cell('D12').value(SKILL_LEGEND);
  sections.forEach((section) => {
    const columns = SKILL_AREAS[section.key] ?? [];
    (section.items ?? []).slice(0, columns.length * SKILL_ROW_COUNT).forEach((item, index) => {
      const { nameColumn, levelColumn } = columns[Math.floor(index / SKILL_ROW_COUNT)];
      const row = SKILL_FIRST_ROW + (index % SKILL_ROW_COUNT);
      setText(sheet.cell(`${nameColumn}${row}`), item.name);
      setText(sheet.cell(`${levelColumn}${row}`), item.level);
    });
  });
}

// 日本語能力(語学資格画面で入力。各項目名の左の欄に記号を書き込む)
// 項目の並び・凡例は入力画面(日常会話・作業会話・仕様書作成・仕様書読解、選択肢 ◎〇△×)に合わせて書き換える
const JAPANESE_LEGEND = '（ ◎流暢 〇普通 △読書き ×不可 ）';
const JAPANESE_CELLS = [
  { valueCell: 'AB7', labelCell: 'AD7', label: '日常会話', field: 'japaneseDailyConversation' },
  { valueCell: 'AG7', labelCell: 'AI7', label: '作業会話', field: 'japaneseWorkConversation' },
  { valueCell: 'AB8', labelCell: 'AD8', label: '仕様書作成', field: 'japaneseSpecWriting' },
  { valueCell: 'AG8', labelCell: 'AI8', label: '仕様書読解', field: 'japaneseSpecReading' }
];

function writeJapanese(sheet, education) {
  sheet.cell('AB6').value(JAPANESE_LEGEND);
  JAPANESE_CELLS.forEach(({ valueCell, labelCell, label, field }) => {
    sheet.cell(labelCell).value(label);
    setText(sheet.cell(valueCell), education[field]);
  });
  // 資格：語学能力のうち外国語類別が日本語のものの資格名(複数ある場合は「、」でつなぐ)
  const qualifications = (education.languages ?? [])
    .filter((language) => language.name?.includes('日本語') && language.qualification)
    .map((language) => language.qualification);
  setText(sheet.cell('AI9'), qualifications.join('、'));
}

// 基本情報(テンプレートの結合セルの左上に書き込む)
// 国籍は入力画面がないため空欄のまま
function writeContactInfo(sheet, info) {
  setText(sheet.cell('F5'), info.furigana);
  setText(sheet.cell('F6'), info.shimei);
  setText(sheet.cell('K6'), info.gender);
  // 生年月日(上段)と年齢(下段)
  setText(sheet.cell('O6'), formatDate(info.birthdate));
  setText(sheet.cell('O7'), isBlank(info.age) ? '' : `${info.age}歳`);
  // 最寄駅(上段は路線名、下段は駅名。「線」「駅」はテンプレートの右の列にある)
  setText(sheet.cell('S6'), info.nearestLine);
  setText(sheet.cell('S7'), info.nearestStation);
  setText(sheet.cell('X6'), info.currentAddress);
  // アピールポイント(備考欄。広い欄のため左上から書き込む)
  // 文章が欄に収まらない場合は、収まるよう行の高さを広げる(テンプレートの高さより低くはしない)
  setText(sheet.cell('F10'), info.appealPoint);
  sheet.cell('F10').style('verticalAlignment', 'top');
  if (info.appealPoint) {
    const width = getCellWidths(sheet, APPEAL_POINT_ROW).get(6) - CELL_PADDING_WIDTH;
    const height = countLines(info.appealPoint, width) * LINE_HEIGHT + ROW_PADDING_HEIGHT;
    const row = sheet.row(APPEAL_POINT_ROW);
    row.height(Math.max(row.height() ?? 0, height));
  }
  // 学歴
  setText(sheet.cell('F9'), formatYearMonth(info.graduateYearMonth));
  setText(sheet.cell('K9'), info.graduatedSchool);
  setText(sheet.cell('T9'), info.major);
  setText(sheet.cell('Y9'), info.academicBackground);
  // 来日年月
  setText(sheet.cell('AD9'), formatYearMonth(info.comingJapanYearMonth));
}

// 業務履歴
function writeDetails(sheet, details, workRangeOptions) {
  for (let index = 1; index < details.length; index++) {
    copyRowFormat(sheet, DETAIL_ROW, DETAIL_ROW + index);
  }
  const lastRow = DETAIL_ROW + Math.max(details.length, 1) - 1;
  sheet.definedName(
    '_xlnm.Print_Area',
    `'${sheet.name()}'!$${PRINT_AREA_COLUMNS[0]}$1:$${PRINT_AREA_COLUMNS[1]}$${lastRow}`
  );

  // 作業範囲の列(見出しの表示名 → 選択肢の値)
  const workRangeColumns = WORK_RANGE_COLUMNS.map((column) => {
    const header = normalize(sheet.cell(`${column}${WORK_RANGE_HEADER_ROW}`).value());
    return { column, option: workRangeOptions.find((option) => normalize(option.label) === header) };
  }).filter(({ option }) => option);

  // 業務履歴の行の各セルの幅(結合セルは結合した列の幅の合計。列番号 → 幅)
  const cellWidths = getCellWidths(sheet, DETAIL_ROW);

  details.forEach((detail, index) => {
    const row = DETAIL_ROW + index;
    sheet.cell(`C${row}`).value(index + 1);
    const end = detail.EndYearMonth__c ? formatYearMonth(detail.EndYearMonth__c) : '現在';
    // 期間は「開始年月」「～」「終了年月」の3行にする
    setText(sheet.cell(`D${row}`), `${formatYearMonth(detail.StartYearMonth__c)}\n～\n${end}`);
    setText(sheet.cell(`H${row}`), detail.Role__c);
    // 業種は未入力の場合「-」にする
    setText(sheet.cell(`I${row}`), detail.IndustryType__c || '-');
    setText(sheet.cell(`J${row}`), detail.Subject__c ? `■${detail.Subject__c}` : '');
    // OS/DB欄(見出しは「OS」「DB」の2段)：運用環境(「/」区切りは改行する)の下にDBを書き込む
    setText(sheet.cell(`U${row}`), formatEnvironment(detail));
    setText(sheet.cell(`X${row}`), formatSkills(detail));
    TOP_ALIGNED_COLUMNS.forEach((column) => sheet.cell(`${column}${row}`).style('verticalAlignment', 'top'));
    const workRanges = new Set((detail.WorkRange__c ?? '').split(';'));
    workRangeColumns.forEach(({ column, option }) => {
      if (workRanges.has(option.value)) {
        sheet.cell(`${column}${row}`).value('●');
      }
    });
    fitRowHeight(sheet, row, cellWidths);
  });
}

// OS/DB欄(運用環境・DBのうち入力のあるものを改行でつなぐ)
function formatEnvironment(detail) {
  return [detail.Environment__c?.replaceAll('/', '\n'), detail.Database__c?.replaceAll('/', '\n')]
    .filter((value) => value)
    .join('\n');
}

// スキルなど(【言語・ツール】の見出しの下に1行ずつ。項目の前には半角スペースを入れる)
function formatSkills(detail) {
  return SKILL_GROUPS.map(({ title, fields }) => {
    const values = fields
      .map((field) => detail[field])
      .filter((value) => value)
      .map((value) => ` ${value}`);
    return values.length ? [title, ...values].join('\n') : '';
  })
    .filter((text) => text)
    .join('\n');
}

// 行の各セルの幅(結合セルは先頭の列に結合した列の幅の合計を持つ。結合の途中の列は持たない)
function getCellWidths(sheet, row) {
  const columnWidth = (column) => sheet.column(column).width() ?? 0;
  const widths = new Map();
  const mergedColumns = new Set();
  Object.keys(sheet._mergeCells ?? {}).forEach((address) => {
    const range = sheet.range(address);
    const start = range.startCell();
    const end = range.endCell();
    if (start.rowNumber() === row && end.rowNumber() === row) {
      let width = 0;
      for (let column = start.columnNumber(); column <= end.columnNumber(); column++) {
        width += columnWidth(column);
        mergedColumns.add(column);
      }
      widths.set(start.columnNumber(), width);
    }
  });
  for (let column = 1; column <= LAST_COLUMN; column++) {
    if (!mergedColumns.has(column)) {
      widths.set(column, columnWidth(column));
    }
  }
  return widths;
}

// 行の高さを内容に合わせる(各セルの文字が折り返された行数の最大から計算する)
// 縦書きのセル(業種など)は1文字を1行として数える(列幅は1文字分のため、文字数分の高さが必要)
function fitRowHeight(sheet, row, cellWidths) {
  let maxLines = 1;
  cellWidths.forEach((width, column) => {
    const cell = sheet.row(row).cell(column);
    const value = cell.value();
    if (typeof value === 'string' && value) {
      const lines = isVerticalText(cell) ? countVerticalLines(value) : countLines(value, width - CELL_PADDING_WIDTH);
      maxLines = Math.max(maxLines, lines);
    }
  });
  sheet.row(row).height(maxLines * LINE_HEIGHT + ROW_PADDING_HEIGHT);
}

// 文字列を幅 width に折り返したときの行数(改行ごとに、文字幅の合計を幅で割って数える)
function countLines(text, width) {
  return text.split('\n').reduce((lines, line) => {
    const textWidth = [...line].reduce(
      (sum, char) => sum + (char.charCodeAt(0) < 0x100 || isHalfWidthKana(char) ? HALF_CHAR_WIDTH : FULL_CHAR_WIDTH),
      0
    );
    return lines + Math.max(1, Math.ceil(textWidth / Math.max(width, HALF_CHAR_WIDTH)));
  }, 0);
}

// 縦書き(Excelの文字の方向「縦書き」)
function isVerticalText(cell) {
  return cell.style('verticalText') === true;
}

// 縦書きの文字列の行数(改行ごとの文字数の最大)
function countVerticalLines(text) {
  return Math.max(...text.split('\n').map((line) => [...line].length));
}

function isHalfWidthKana(char) {
  const code = char.charCodeAt(0);
  return code >= 0xff61 && code <= 0xff9f;
}

// 行の書式(セルのスタイル・結合)を複製する(値・行の高さは複製しない)
function copyRowFormat(sheet, fromRow, toRow) {
  const source = sheet.row(fromRow);
  const target = sheet.row(toRow);
  for (let column = 1; column <= LAST_COLUMN; column++) {
    const sourceCell = source.cell(column);
    const targetCell = target.cell(column);
    // xlsx-populate の内部の値(スタイルを変更したセルは _style、未変更は _styleId を持つ)
    targetCell._styleId = sourceCell._style ? sourceCell._style.id() : sourceCell._styleId;
    targetCell._style = undefined;
  }
  // 元の行の中だけの結合を複製する
  Object.keys(sheet._mergeCells ?? {}).forEach((address) => {
    const range = sheet.range(address);
    const start = range.startCell();
    const end = range.endCell();
    if (start.rowNumber() === fromRow && end.rowNumber() === fromRow) {
      sheet.range(toRow, start.columnNumber(), toRow, end.columnNumber()).merged(true);
    }
  });
}

// 見出しの比較用(空白・改行を除く)
function normalize(value) {
  return typeof value === 'string' ? value.replace(/\s/g, '') : '';
}

// 年月(yyyyMM)を yyyy/MM にする
function formatYearMonth(value) {
  return value ? `${value.slice(0, 4)}/${value.slice(4, 6)}` : '';
}

// 日付(yyyy-MM-dd)を yyyy/MM/dd にする
function formatDate(value) {
  return value ? value.replaceAll('-', '/') : '';
}

function isBlank(value) {
  return value === null || value === undefined || value === '';
}

// 文字列(未入力の場合はセルを空にする)
function setText(cell, value) {
  cell.value(isBlank(value) ? undefined : String(value));
}
