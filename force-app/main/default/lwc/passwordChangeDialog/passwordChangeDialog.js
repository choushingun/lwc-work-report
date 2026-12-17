/**
 * パスワード変更ダイアログ(PCは個人情報設定画面、モバイルはヘッダーの写真の吹き出しから開く)
 *
 * 現在のパスワード・新しいパスワード・新しいパスワード(確認)を入力し、パスワードを変更する。
 * エラーはダイアログ内に表示する。
 * 表示・非表示は呼び出し元で lwc:if により切り替える。
 * イベント : success(変更した。detail = { message })、close(キャンセルボタン・×ボタン・Escキー)
 */
import { LightningElement } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import changePassword from '@salesforce/apex/PersonalSettingController.changePassword';
import { getSessionKey, isSessionInvalidError, redirectToLogin } from 'c/auth';

const SYSTEM_ERROR_MESSAGE = '処理に失敗しました。時間をおいて再度お試しください。';
// 現在のパスワードの不一致・ロック中(ログインと同じく、続けて5回間違えると15分間ロックされる)
const CURRENT_PASSWORD_ERROR_MESSAGE =
  '現在のパスワードが正しくありません。続けて5回間違えると、15分間ログイン・パスワード変更ができなくなります。';
const MIN_PASSWORD_LENGTH = 4;
const MAX_PASSWORD_LENGTH = 16;

export default class PasswordChangeDialog extends NavigationMixin(LightningElement) {
  // 処理中(ボタンを押せないようにする)
  isLoading = false;
  // 変更に失敗した場合のエラーメッセージ(ダイアログ内に赤字で表示する)
  errorMessage = '';

  currentPassword = '';
  newPassword = '';
  newPasswordConfirm = '';
  minLength = MIN_PASSWORD_LENGTH;
  maxLength = MAX_PASSWORD_LENGTH;
  lengthMessage = `パスワードは${MIN_PASSWORD_LENGTH}～${MAX_PASSWORD_LENGTH}文字で入力してください。`;
  focused = false;

  // 開いたときは現在のパスワードにフォーカスする
  renderedCallback() {
    if (!this.focused) {
      this.focused = true;
      this.template.querySelector('lightning-input[data-name="currentPassword"]')?.focus();
    }
  }

  handleInputChange(event) {
    this[event.target.dataset.name] = event.target.value;
  }

  async handleSave() {
    if (this.isLoading || !this.validate()) {
      return;
    }
    this.errorMessage = '';
    this.isLoading = true;
    try {
      const message = await changePassword({
        sessionKey: getSessionKey(),
        currentPassword: this.currentPassword,
        newPassword: this.newPassword
      });
      if (!message) {
        this.errorMessage = CURRENT_PASSWORD_ERROR_MESSAGE;
        return;
      }
      this.dispatchEvent(new CustomEvent('success', { detail: { message } }));
    } catch (error) {
      if (isSessionInvalidError(error)) {
        redirectToLogin(this);
        return;
      }
      this.errorMessage = error?.body?.message || SYSTEM_ERROR_MESSAGE;
    } finally {
      this.isLoading = false;
    }
  }

  // 必須・文字数は各入力欄で、確認用との一致・現在のパスワードとの違いはここでチェックする
  validate() {
    const inputs = [...this.template.querySelectorAll('lightning-input')];
    const newInput = inputs.find((input) => input.dataset.name === 'newPassword');
    const confirmInput = inputs.find((input) => input.dataset.name === 'newPasswordConfirm');
    newInput.setCustomValidity(
      this.newPassword && this.newPassword === this.currentPassword
        ? '現在のパスワードと異なるパスワードを入力してください。'
        : ''
    );
    confirmInput.setCustomValidity(
      this.newPasswordConfirm && this.newPassword !== this.newPasswordConfirm ? 'パスワードが一致しません。' : ''
    );
    return inputs.reduce((isValid, input) => input.reportValidity() && isValid, true);
  }

  handleClose() {
    if (!this.isLoading) {
      this.dispatchEvent(new CustomEvent('close'));
    }
  }

  // Escキーで閉じる、Enterキーで変更する
  handleKeyDown(event) {
    if (event.key === 'Escape') {
      this.handleClose();
    } else if (event.key === 'Enter') {
      this.handleSave();
    }
  }
}
