/**
 * 技術経験の追加ダイアログ(履歴書の技術経験画面用)
 *
 * カテゴリ(OS・データベース・開発言語＆ツール・Salesforce)・名称・経験を入力する。
 * 表示・非表示は呼び出し元で lwc:if により切り替える。
 * categories にカテゴリの選択肢({ label, value(分類のキー), suggestions(名称の候補), names(登録済みの名称) })、options に経験の選択肢を渡す。
 * 保存前に、選択したカテゴリに同じ名称(大文字・小文字は区別しない)が登録済みでないか確認する。
 * 名称は選択したカテゴリの候補から選ぶか、手入力する。
 * skill に初期値({ category })を渡す。新しい skill を渡すと入力内容を入れ替える(「保存して新規」の後など)。
 * 保存処理は呼び出し元で行い、処理中は is-loading、エラーは error-message で渡す(成功時のメッセージは出さない)。
 * イベント : save(保存・保存して新規ボタン。detail: { data: { category, name, level }, andNew })
 *            close(キャンセルボタン・×ボタン・Escキー。入力内容がある場合は確認してから)
 * メソッド : isChanged()(入力内容に変更があるか。画面を離れるときの確認用)
 */
import { LightningElement, api } from 'lwc';

const DISCARD_MESSAGES = ['入力内容を破棄してダイアログを閉じますか？', '保存されていない内容は失われます。'];

export default class ResumeSkillDialog extends LightningElement {
  @api categories = [];
  @api options = [];
  @api isLoading = false;
  @api errorMessage = '';

  category = '';
  name = '';
  level = '';
  // 開いたとき(または入れ替えたとき)の入力内容(変更確認用。getInputs() の JSON)
  savedInputs = '';
  showDiscardConfirm = false;
  discardMessages = DISCARD_MESSAGES;
  // 開いたとき・入れ替えたときにフォーカスする(カテゴリ選択済みなら名称)
  needsFocus = true;
  // 入力欄を作り直すためのキー(入れ替えのたびに変える)
  formKey = 0;
  _skill;

  @api
  get skill() {
    return this._skill;
  }

  set skill(value) {
    this._skill = value;
    this.category = value?.category ?? '';
    this.name = '';
    this.level = '';
    this.savedInputs = JSON.stringify(this.getInputs());
    this.formKey++;
    this.needsFocus = true;
  }

  get formKeys() {
    return [`form-${this.formKey}`];
  }

  get categoryOptions() {
    return (this.categories ?? []).map(({ label, value }) => ({ label, value }));
  }

  // 選択中のカテゴリの名称の候補(カテゴリ未選択の場合はなし)
  get suggestions() {
    return (this.categories ?? []).find((category) => category.value === this.category)?.suggestions ?? [];
  }

  get selectedCategory() {
    return (this.categories ?? []).find((category) => category.value === this.category);
  }

  get categoryLabel() {
    return this.selectedCategory?.label ?? '';
  }

  // 選択したカテゴリに同じ名称が登録済みか
  isDuplicate() {
    const name = this.name.trim().toLowerCase();
    return !!name && (this.selectedCategory?.names ?? []).some((value) => value.toLowerCase() === name);
  }

  renderedCallback() {
    if (this.needsFocus) {
      this.needsFocus = false;
      this.template.querySelector(this.category ? '.name' : '.category')?.focus();
    }
  }

  // 入力中の技術経験(名称の前後の空白は除く)
  getInputs() {
    return { category: this.category, name: this.name.trim(), level: this.level };
  }

  @api
  isChanged() {
    return JSON.stringify(this.getInputs()) !== this.savedInputs;
  }

  handleInputChange(event) {
    this[event.target.dataset.field] = event.detail.value ?? '';
    // カテゴリを変えたら、名称の重複のエラーを消す
    if (event.target.dataset.field === 'category') {
      this.template.querySelector('.name')?.setCustomValidity('');
    }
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
    // 重複チェック(名称欄のエラーとして表示する)
    const nameInput = this.template.querySelector('.name');
    nameInput.setCustomValidity(
      this.isDuplicate() ? `${this.categoryLabel}に「${this.name.trim()}」は登録済みです。` : ''
    );
    const inputs = [...this.template.querySelectorAll('.skill-input')];
    // すべての欄のエラーを表示するため、reduce で全件確認する
    if (!inputs.reduce((valid, input) => input.reportValidity() && valid, true)) {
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
      this.showDiscardConfirm = true;
      return;
    }
    this.dispatchEvent(new CustomEvent('close'));
  }

  handleDiscardConfirm() {
    this.showDiscardConfirm = false;
    this.dispatchEvent(new CustomEvent('close'));
  }

  handleDiscardCancel() {
    this.showDiscardConfirm = false;
  }

  handleKeyDown(event) {
    if (event.key === 'Escape' && !this.showDiscardConfirm) {
      this.handleClose();
    }
  }
}
