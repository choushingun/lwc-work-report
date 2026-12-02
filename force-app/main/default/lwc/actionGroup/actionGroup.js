import { LightningElement, api } from 'lwc';

/**
 * カード右上のボタン群(Salesforce標準画面と同じ)。
 * PC は全ボタンを横に並べ、モバイル(幅 48em 未満)は先頭 mobile-visible-count 件のボタンと、残りをまとめた▼メニューを表示する。
 * モバイルでボタンとして表示する項目は、mobileVisible: true で指定することもできる(指定した項目があれば、その項目だけを表示する)。
 * モバイルで表示しない項目は mobileHidden: true で指定する(ボタンにも▼メニューにも入れない)。
 * actions : [{ name, label, title, disabled, mobileVisible, mobileHidden }](name は選択時に返す値)
 * イベント : action(ボタン・メニュー項目を選んだ。detail: { name })
 */
export default class ActionGroup extends LightningElement {
  @api actions = [];
  // モバイルでボタンとして表示する件数(残りは▼メニューに入れる)
  @api mobileVisibleCount = 1;
  // モバイルの▼メニューを開いている
  isMenuOpen = false;

  get items() {
    return (this.actions ?? []).filter((action) => action).map((action) => ({ ...action, key: action.name }));
  }

  // モバイルで表示する項目(mobileHidden の項目を除く)
  get mobileItems() {
    return this.items.filter((item) => !item.mobileHidden);
  }

  get visibleCount() {
    const count = Number(this.mobileVisibleCount);
    return Number.isInteger(count) && count >= 0 ? count : 1;
  }

  // モバイルでボタンとして表示する項目の name(mobileVisible の指定がなければ先頭から mobile-visible-count 件)
  get mobileNames() {
    const specified = this.mobileItems.filter((item) => item.mobileVisible);
    return (specified.length ? specified : this.mobileItems.slice(0, this.visibleCount)).map((item) => item.name);
  }

  get mobileButtons() {
    return this.mobileItems.filter((item) => this.mobileNames.includes(item.name));
  }

  get overflowItems() {
    return this.mobileItems
      .filter((item) => !this.mobileNames.includes(item.name))
      .map((item) => ({ ...item, ariaDisabled: item.disabled ? 'true' : 'false' }));
  }

  get hasOverflow() {
    return this.overflowItems.length > 0;
  }

  // メニューの項目がすべて押せない場合は▼も押せないようにする
  get overflowDisabled() {
    return this.overflowItems.every((item) => item.disabled);
  }

  get triggerClass() {
    return `slds-dropdown-trigger slds-dropdown-trigger_click slds-button_last${this.isMenuOpen ? ' slds-is-open' : ''}`;
  }

  get menuExpanded() {
    return this.isMenuOpen ? 'true' : 'false';
  }

  handleClick(event) {
    this.notify(event.currentTarget.dataset.name);
  }

  handleMenuToggle() {
    this.isMenuOpen = !this.isMenuOpen;
  }

  // 押せない項目は選べない
  handleMenuSelect(event) {
    event.preventDefault();
    const { name } = event.currentTarget.dataset;
    if (this.overflowItems.find((item) => item.name === name)?.disabled) {
      return;
    }
    this.isMenuOpen = false;
    this.notify(name);
  }

  // メニューの外にフォーカスが移ったら閉じる
  handleMenuFocusOut(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      this.isMenuOpen = false;
    }
  }

  // Escキーでメニューを閉じて▼にフォーカスを戻す
  handleMenuKeyDown(event) {
    if (event.key === 'Escape' && this.isMenuOpen) {
      event.stopPropagation();
      this.isMenuOpen = false;
      this.template.querySelector('.menu-button')?.focus();
    }
  }

  notify(name) {
    this.dispatchEvent(new CustomEvent('action', { detail: { name } }));
  }
}
