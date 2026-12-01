/**
 * 候補付きの入力欄(候補から選択するか手入力する。履歴書の技術経験の名称用)
 *
 * 入力欄にフォーカスすると候補を表示し、入力した文字を含む候補に絞り込む(大文字・小文字は区別しない)。
 * 候補は ↑↓ キーで移動して Enter で選ぶか、クリックで選ぶ。Esc キーで閉じる。
 * イベント : change(入力・選択のたび。detail: { value })
 * メソッド : reportValidity()・focus()・setCustomValidity(message)(重複などのエラー。値を変更すると消える)
 */
import { LightningElement, api } from 'lwc';

// 表示する候補の最大件数
const MAX_ITEMS = 50;

export default class SkillNameInput extends LightningElement {
  @api label = '';
  @api variant = 'standard';
  @api placeholder = '';
  @api maxLength;
  @api required = false;
  @api messageWhenValueMissing;
  @api
  get value() {
    return this._value;
  }

  set value(value) {
    this._value = value ?? '';
  }
  @api suggestions = [];

  _value = '';
  isOpen = false;
  // ↑↓キーで選択中の候補の位置(-1 は未選択)
  activeIndex = -1;

  @api
  reportValidity() {
    return this.template.querySelector('lightning-input').reportValidity();
  }

  // 独自のエラー(空文字で解除)
  @api
  setCustomValidity(message) {
    this.template.querySelector('lightning-input').setCustomValidity(message);
  }

  @api
  focus() {
    this.template.querySelector('lightning-input').focus();
  }

  // 入力した文字を含む候補(入力した値と同じ候補だけの場合は出さない)
  get filtered() {
    const text = this._value.trim().toLowerCase();
    const values = (this.suggestions ?? []).filter((value) => !text || value.toLowerCase().includes(text));
    if (values.length === 1 && values[0].toLowerCase() === text) {
      return [];
    }
    return values.slice(0, MAX_ITEMS);
  }

  get items() {
    return this.filtered.map((value, index) => ({
      value,
      isActive: index === this.activeIndex ? 'true' : 'false',
      className: `slds-media slds-listbox__option slds-listbox__option_plain slds-media_small${
        index === this.activeIndex ? ' slds-has-focus' : ''
      }`
    }));
  }

  get showList() {
    return this.isOpen && this.filtered.length > 0;
  }

  handleFocus() {
    this.isOpen = true;
  }

  // 入力欄から離れたら候補を閉じる
  handleFocusOut() {
    this.isOpen = false;
    this.activeIndex = -1;
  }

  handleChange(event) {
    event.stopPropagation();
    this.isOpen = true;
    this.activeIndex = -1;
    this.setValue(event.detail.value ?? '');
  }

  handleKeyDown(event) {
    const count = this.filtered.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.isOpen) {
        this.isOpen = true;
        return;
      }
      if (count) {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        this.activeIndex = (this.activeIndex + step + count) % count;
        this.scrollToActive();
      }
    } else if (event.key === 'Enter' && this.showList && this.activeIndex >= 0) {
      event.preventDefault();
      this.select(this.filtered[this.activeIndex]);
    } else if (event.key === 'Escape' && this.showList) {
      // ダイアログの Esc(閉じる)に伝わらないようにする
      event.stopPropagation();
      this.isOpen = false;
      this.activeIndex = -1;
    }
  }

  // クリックで選ぶ(mousedown で入力欄のフォーカスを外さない)
  handleOptionMouseDown(event) {
    event.preventDefault();
    this.select(event.currentTarget.dataset.value);
  }

  select(value) {
    this.isOpen = false;
    this.activeIndex = -1;
    this.setValue(value);
    // 値を入れる前のエラー表示(未入力など)が残らないよう、描画後に確認し直す
    Promise.resolve().then(() => this.reportValidity());
  }

  setValue(value) {
    this.template.querySelector('lightning-input')?.setCustomValidity('');
    this._value = value;
    this.dispatchEvent(new CustomEvent('change', { detail: { value } }));
  }

  scrollToActive() {
    // 描画後に選択中の候補を見える位置へスクロールする
    Promise.resolve().then(() => {
      this.template.querySelector('.slds-has-focus')?.scrollIntoView({ block: 'nearest' });
    });
  }
}
