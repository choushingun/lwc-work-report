/**
 * 履歴詳細の入力ダイアログ(履歴書画面用。新規作成・編集・複製)
 *
 * 頻繁に入力するため、画面遷移せずに履歴書画面の上で入力する。
 * 表示・非表示は呼び出し元で lwc:if により切り替える。
 * detail に ResumeController.getDetail の結果(DetailData)を渡す。id が null の場合は新規作成。
 * 新しい detail を渡すと入力内容を入れ替える(「保存して新規」の後など)。
 * 保存処理は呼び出し元で行い、処理中は is-loading、エラーは error-message、
 * 「保存して新規」の完了は notice-message で渡す。
 * 編集時は前へ・次へボタンを表示する(前後の履歴詳細があるかは has-previous / has-next で渡す)。
 * イベント : save(保存・保存して新規ボタン。detail: { data(DetailData の形), andNew })
 *            close(キャンセルボタン・×ボタン・Escキー。入力内容に変更がある場合は確認してから)
 *            move(前へ・次へボタン。detail: { direction(-1:前へ、1:次へ) }。入力内容に変更がある場合は確認してから)
 * メソッド : isChanged()(入力内容に変更があるか。画面を離れるときの確認用)
 */
import { LightningElement, api } from 'lwc';

// 言語・ツールの欄の数
const ITEM_COUNT = 6;

const DISCARD_MESSAGES = ['入力内容を破棄してダイアログを閉じますか？', '保存されていない内容は失われます。'];
const DISCARD_PREVIOUS_MESSAGES = [
  '入力内容を破棄して前の履歴詳細へ移動しますか？',
  '保存されていない内容は失われます。'
];
const DISCARD_NEXT_MESSAGES = ['入力内容を破棄して次の履歴詳細へ移動しますか？', '保存されていない内容は失われます。'];

// 言語・ツールの入力欄(label は「言語・ツール1」～「言語・ツール6」。未入力は空文字)
function toItems(values) {
  return Array.from({ length: ITEM_COUNT }, (_, index) => ({
    key: `${index}`,
    label: `言語・ツール${index + 1}`,
    value: values?.[index] ?? ''
  }));
}

// 未入力は null(前後の空白は除く)
function toValue(value) {
  return value?.trim() || null;
}

export default class ResumeDetailDialog extends LightningElement {
  @api title = '';
  @api isLoading = false;
  @api errorMessage = '';
  @api noticeMessage = '';
  @api hasPrevious = false;
  @api hasNext = false;

  detailId = null;
  // 開始年月・終了年月(yyyyMM)
  startYearMonth = '';
  endYearMonth = '';
  industryType = '';
  subject = '';
  role = '';
  environment = '';
  db = '';
  // 言語・ツール1～6(項目は LanguageTool1～6)
  languageTools = toItems();
  workRanges = [];
  roleOptions = [];
  workRangeOptions = [];
  // 開いたとき(または入れ替えたとき)の入力内容(変更確認用。getInputs() の JSON)
  savedInputs = '';
  // 入力内容破棄の確認ダイアログを表示中
  showDiscardConfirm = false;
  discardMessages = DISCARD_MESSAGES;
  // 破棄の確認後に移動する方向(-1:前へ、1:次へ。null はダイアログを閉じる)
  pendingMove = null;
  // 開始日にフォーカスする(開いたとき・入れ替えたとき)
  needsFocus = true;
  _detail;

  @api
  get detail() {
    return this._detail;
  }

  set detail(value) {
    this._detail = value;
    this.detailId = value?.id ?? null;
    this.startYearMonth = value?.startYearMonth ?? '';
    this.endYearMonth = value?.endYearMonth ?? '';
    this.industryType = value?.industryType ?? '';
    this.subject = value?.subject ?? '';
    this.role = value?.role ?? '';
    this.environment = value?.environment ?? '';
    this.db = value?.db ?? '';
    this.languageTools = toItems(value?.languageTools);
    this.roleOptions = [{ label: '--なし--', value: '' }, ...(value?.roleOptions ?? [])];
    this.workRangeOptions = value?.workRangeOptions ?? [];
    // 選択中の値は選択肢の順に並べる(チェックの付け外しで並びが変わらないようにする)
    const workRanges = value?.workRanges ?? [];
    this.workRanges = this.workRangeOptions.map((option) => option.value).filter((v) => workRanges.includes(v));
    this.savedInputs = JSON.stringify(this.getInputs());
    this.needsFocus = true;
  }

  // 「保存して新規」は新規作成時のみ
  get isNew() {
    return !this.detailId;
  }

  // 前へ・次へは編集時のみ
  get showMoveButtons() {
    return !this.isNew;
  }

  get isPreviousDisabled() {
    return this.isLoading || !this.hasPrevious;
  }

  get isNextDisabled() {
    return this.isLoading || !this.hasNext;
  }

  // 終了年月は予定も入力できるよう、5年先の12月まで選べるようにする
  get endYearMonthMax() {
    return `${new Date().getFullYear() + 5}12`;
  }

  // 作業範囲の選択肢(チェック状態付き)
  get workRangeItems() {
    return this.workRangeOptions.map((option) => ({
      ...option,
      checked: this.workRanges.includes(option.value)
    }));
  }

  get isAllWorkRangesChecked() {
    return this.workRangeOptions.length > 0 && this.workRanges.length === this.workRangeOptions.length;
  }

  renderedCallback() {
    if (this.needsFocus) {
      this.needsFocus = false;
      this.template.querySelector('.start-year-month')?.focus();
    }
  }

  // 入力中の履歴詳細(Apex の DetailData の形。未入力は null)
  getInputs() {
    // 言語・ツール1～6は、未入力の欄を詰めて前から順に入れる
    const items = this.languageTools.map((item) => toValue(item.value)).filter((value) => value);
    const packed = Array.from({ length: ITEM_COUNT }, (_, index) => items[index] ?? null);
    return {
      id: this.detailId,
      startYearMonth: this.startYearMonth || null,
      endYearMonth: this.endYearMonth || null,
      industryType: toValue(this.industryType),
      subject: toValue(this.subject),
      role: this.role || null,
      environment: toValue(this.environment),
      db: toValue(this.db),
      languageTools: packed,
      workRanges: [...this.workRanges]
    };
  }

  @api
  isChanged() {
    return JSON.stringify(this.getInputs()) !== this.savedInputs;
  }

  handleInputChange(event) {
    this[event.target.dataset.field] = event.detail.value ?? '';
  }

  // 言語・ツールの入力欄(data-field は languageTools)
  handleItemChange(event) {
    const { field, key } = event.target.dataset;
    const value = event.detail.value ?? '';
    this[field] = this[field].map((item) => (item.key === key ? { ...item, value } : item));
  }

  handleWorkRangeChange(event) {
    const value = event.target.dataset.value;
    const checked = event.detail.checked;
    this.workRanges = this.workRangeOptions
      .map((option) => option.value)
      .filter((optionValue) => (optionValue === value ? checked : this.workRanges.includes(optionValue)));
  }

  // すべて選択(チェックを付けるとすべて選択、外すとすべて解除)
  handleAllWorkRangesChange(event) {
    this.workRanges = event.detail.checked ? this.workRangeOptions.map((option) => option.value) : [];
  }

  handleSave() {
    this.save(false);
  }

  handleSaveAndNew() {
    this.save(true);
  }

  save(andNew) {
    if (this.isLoading) {
      return;
    }
    const inputs = [...this.template.querySelectorAll('.detail-input')];
    const isValid = inputs.reduce((valid, input) => input.reportValidity() && valid, true);
    if (!isValid) {
      return;
    }
    this.dispatchEvent(new CustomEvent('save', { detail: { data: this.getInputs(), andNew } }));
  }

  // 入力内容に変更がある場合のみ破棄の確認ダイアログを開く
  handleClose() {
    if (this.isLoading) {
      return;
    }
    if (this.isChanged()) {
      this.pendingMove = null;
      this.discardMessages = DISCARD_MESSAGES;
      this.showDiscardConfirm = true;
      return;
    }
    this.dispatchEvent(new CustomEvent('close'));
  }

  handlePrevious() {
    this.move(-1);
  }

  handleNext() {
    this.move(1);
  }

  // 前後の履歴詳細へ移動する(入力内容に変更がある場合のみ破棄の確認ダイアログを開く)
  move(direction) {
    if (this.isLoading || (direction < 0 ? !this.hasPrevious : !this.hasNext)) {
      return;
    }
    if (this.isChanged()) {
      this.pendingMove = direction;
      this.discardMessages = direction < 0 ? DISCARD_PREVIOUS_MESSAGES : DISCARD_NEXT_MESSAGES;
      this.showDiscardConfirm = true;
      return;
    }
    this.dispatchEvent(new CustomEvent('move', { detail: { direction } }));
  }

  handleDiscardConfirm() {
    this.showDiscardConfirm = false;
    const direction = this.pendingMove;
    this.pendingMove = null;
    if (direction) {
      this.dispatchEvent(new CustomEvent('move', { detail: { direction } }));
    } else {
      this.dispatchEvent(new CustomEvent('close'));
    }
  }

  handleDiscardCancel() {
    this.showDiscardConfirm = false;
    this.pendingMove = null;
  }

  handleKeyDown(event) {
    if (event.key === 'Escape' && !this.showDiscardConfirm) {
      this.handleClose();
    }
  }
}
