import { LightningElement } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import getSkill from '@salesforce/apex/ResumeSkillController.getSkill';
import saveSkill from '@salesforce/apex/ResumeSkillController.saveSkill';
import { getSessionKey, isSessionInvalidError, redirectToLogin } from 'c/auth';
import { setLeaveGuard, clearLeaveGuard } from 'c/leaveGuard';

const SYSTEM_ERROR_MESSAGE = '処理に失敗しました。時間をおいて再度お試しください。';
const RESUME_PAGE = 'resume__c';

export default class ResumeSkill extends NavigationMixin(LightningElement) {
  // 技術経験の分類と明細
  // 明細は { id(画面内の識別用), name(名称), level(経験レベル) }(すべて保存済み)
  skillSections = [];
  // 経験レベルの選択肢
  options = [];
  // 明細の識別用の連番
  nextItemId = 0;
  // 技術経験の追加ダイアログ(null は非表示)
  // { skill(初期値 { category }), errorMessage }
  skillDialog = null;
  isLoading = false;
  // 画面遷移中(遷移が終わるまでスピナーを表示し続ける)
  isNavigating = false;
  // ログイン確認済み(確認できるまで画面を表示しない)
  isAuthenticated = false;
  errorMessage = '';
  // 表示中のダイアログ(共通ダイアログで表示する。null は非表示)
  // { title, messages, confirmLabel, cancelLabel, isError, onConfirm(確定時の処理) }
  dialog = null;

  // 追加ダイアログに入力中に(メニュー・ブラウザやタブを閉じるなどで)画面を離れるときの確認
  leaveGuard = {
    isDirty: () => this.isAuthenticated && !this.isNavigating && this.isSkillDialogChanged(),
    confirmLeave: (onLeave) => {
      this.dialog = {
        title: '入力内容の破棄',
        messages: ['入力内容を破棄して画面を移動しますか？', '保存されていない内容は失われます。'],
        confirmLabel: 'はい',
        cancelLabel: 'いいえ',
        onConfirm: () => {
          this.isNavigating = true;
          onLeave();
        }
      };
    }
  };

  connectedCallback() {
    setLeaveGuard(this.leaveGuard);
    if (!getSessionKey()) {
      redirectToLogin(this);
      return;
    }
    this.callApex(() => this.fetchSkill());
  }

  disconnectedCallback() {
    clearLeaveGuard(this.leaveGuard);
  }

  get showPageError() {
    return !this.isAuthenticated && this.errorMessage;
  }

  // 画面表示用の分類
  get sections() {
    return this.skillSections.map((section) => ({ ...section, hasItems: section.items.length > 0 }));
  }

  async fetchSkill() {
    const data = await this.loadSkills();
    this.options = data.options ?? [];
    this.isAuthenticated = true;
  }

  // 技術経験を取得して一覧を表示し直す(初期表示・追加・削除の後)
  async loadSkills() {
    const data = await getSkill({ sessionKey: getSessionKey() });
    this.skillSections = (data.sections ?? []).map((section) => ({
      key: section.key,
      label: section.label,
      suggestions: section.suggestions ?? [],
      items: (section.items ?? []).map((item) => this.newItem(item.name, item.level))
    }));
    return data;
  }

  // カテゴリの選択肢(追加ダイアログ用。値は分類のキー。名称の候補は登録済みの名称を除く)
  get categories() {
    return this.skillSections.map((section) => {
      const names = new Set(section.items.map((item) => item.name.toLowerCase()));
      return {
        label: section.label,
        value: section.key,
        names: section.items.map((item) => item.name),
        suggestions: section.suggestions.filter((name) => !names.has(name.toLowerCase()))
      };
    });
  }

  newItem(name, level) {
    return { id: this.nextItemId++, name: name ?? '', level: level ?? '' };
  }

  findItem(sectionKey, id) {
    return this.skillSections.find((section) => section.key === sectionKey)?.items.find((item) => item.id === id);
  }

  // 保存する技術経験(登録済みの明細から removeId の明細を除き、added を渡した場合はそのカテゴリの末尾に追加する)
  buildSkills(removeId, added) {
    return this.skillSections.map((section) => {
      const items = section.items
        .filter((item) => item.id !== removeId)
        .map((item) => ({ name: item.name, level: item.level }));
      if (added?.category === section.key) {
        items.push({ name: added.name, level: added.level });
      }
      return { key: section.key, items };
    });
  }

  // カード右上のボタン(モバイルは先頭のボタンと▼メニューで表示する。name は押したときに呼ぶ処理)
  get headerActions() {
    return [
      { name: 'handleAddSkill', label: '技術経験追加', disabled: this.isLoading },
      { name: 'handleBack', label: '履歴書画面へ', disabled: this.isLoading }
    ];
  }

  handleHeaderAction(event) {
    this[event.detail.name]();
  }

  // 技術経験追加ボタン(追加ダイアログを開く)
  handleAddSkill() {
    this.skillDialog = { skill: { category: '' }, errorMessage: '' };
  }

  // 追加ダイアログの保存(保存して新規の場合は、同じカテゴリで続けて入力できるようにする)
  async handleSkillDialogSave(event) {
    const { data, andNew } = event.detail;
    this.skillDialog = { ...this.skillDialog, errorMessage: '' };
    this.isLoading = true;
    try {
      await saveSkill({ sessionKey: getSessionKey(), sections: this.buildSkills(null, data) });
      await this.loadSkills();
      this.skillDialog = andNew ? { skill: { category: data.category }, errorMessage: '' } : null;
    } catch (error) {
      if (isSessionInvalidError(error)) {
        redirectToLogin(this);
        return;
      }
      this.skillDialog = { ...this.skillDialog, errorMessage: error?.body?.message || SYSTEM_ERROR_MESSAGE };
    } finally {
      this.isLoading = false;
    }
  }

  handleSkillDialogClose() {
    this.skillDialog = null;
  }

  isSkillDialogChanged() {
    return !!this.skillDialog && !!this.template.querySelector('c-resume-skill-dialog')?.isChanged();
  }

  // 明細の削除(確認後、この明細を除いて保存する)
  handleItemDelete(event) {
    const sectionKey = event.currentTarget.dataset.section;
    const id = Number(event.currentTarget.dataset.id);
    const target = this.findItem(sectionKey, id);
    this.dialog = {
      title: '技術経験の削除',
      messages: [`「${target.name}」を削除しますか？`],
      confirmLabel: 'はい',
      cancelLabel: 'いいえ',
      onConfirm: () =>
        this.callApex(async () => {
          await saveSkill({ sessionKey: getSessionKey(), sections: this.buildSkills(id) });
          await this.loadSkills();
        })
    };
  }

  // 履歴書トップ画面へ戻る(一覧は保存済みの内容のみのため確認しない)
  handleBack() {
    if (this.isLoading) {
      return;
    }
    this.isNavigating = true;
    this.navigateToResume();
  }

  navigateToResume() {
    this[NavigationMixin.Navigate]({ type: 'comm__namedPage', attributes: { name: RESUME_PAGE } });
  }

  // ダイアログの確定ボタン(ダイアログを閉じてから確定時の処理を行う)
  handleDialogConfirm() {
    const onConfirm = this.dialog?.onConfirm;
    this.dialog = null;
    onConfirm?.();
  }

  // ダイアログのキャンセルボタン・×ボタン・Escキー
  handleDialogClose() {
    this.dialog = null;
  }

  // Apex呼び出し共通処理(ローディング表示・エラー処理・セッション切れ時のログイン画面遷移)
  // エラーは、画面表示後(ボタン押下時)はダイアログ、初期表示時は画面上部に表示する
  async callApex(action) {
    this.errorMessage = '';
    this.isLoading = true;
    let errorMessage;
    try {
      await action();
    } catch (error) {
      if (isSessionInvalidError(error)) {
        redirectToLogin(this);
        return;
      }
      errorMessage = error?.body?.message || SYSTEM_ERROR_MESSAGE;
    } finally {
      this.isLoading = this.isNavigating;
    }
    if (errorMessage) {
      if (this.isAuthenticated) {
        this.dialog = { title: 'エラー', messages: errorMessage, confirmLabel: 'OK', isError: true };
      } else {
        this.errorMessage = errorMessage;
      }
    }
  }
}
