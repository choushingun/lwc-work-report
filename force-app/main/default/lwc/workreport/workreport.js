import { LightningElement, wire } from 'lwc';
import { NavigationMixin, CurrentPageReference } from 'lightning/navigation';
import getReport from '@salesforce/apex/WorkreportController.getReport';
import clockInOut from '@salesforce/apex/WorkreportListController.clockInOut';
import getCompleteData from '@salesforce/apex/WorkreportController.getCompleteData';
import completeReport from '@salesforce/apex/WorkreportController.completeReport';
import cancelCompleteReport from '@salesforce/apex/WorkreportController.cancelCompleteReport';
import getReportFile from '@salesforce/apex/WorkreportController.getReportFile';
import { getSessionKey, isSessionInvalidError, redirectToLogin } from 'c/auth';
import { createWorkreportFile } from './workreportFile';

const SYSTEM_ERROR_MESSAGE = '処理に失敗しました。時間をおいて再度お試しください。';
// 勤務実績入力画面(Experience Builderのページ名)
const WORKTIME_INPUT_PAGE = 'worktime_input__c';
// 勤務表作成画面(編集モードで開く)
const CREATE_WORK_PAGE = 'workreport_input__c';
// プロジェクト・プロジェクトコードの表示文字数(超える分はマウスを乗せると表示する)
const PROJECT_DISPLAY_LENGTH = 20;
// 承認日時を表示する状況(それ以外は申請日時を表示する)
const APPROVED_STATUSES = ['承認済', '却下'];

export default class Workreport extends NavigationMixin(LightningElement) {
  reportId;
  report = {};
  // ログイン社員本人の勤務表(false は上長として部下の勤務表を参照のみ)
  isOwner = false;
  worktimes = [];
  isCurrentMonth = false;
  isReadonly = true;
  // 締め取消できる(作成完了で、対象の年月の場合)
  canCancelComplete = false;
  // 月末締めできる年月(当月以前)
  isClosableMonth = false;
  // 勤務表ファイル(月末締めで添付したExcel)がある
  hasReportFile = false;
  reportFileName;
  messages = [];
  isLoading = false;
  // ログイン確認済み(確認できるまで画面を表示しない)
  isAuthenticated = false;
  errorMessage = '';
  // 日時はSalesforce標準画面と同じ24時間表記(例：2026/11/09 0:15)にする
  hour12 = false;
  // 表示中のダイアログ(確認・処理結果を1つの共通ダイアログで切り替えて表示する。null は非表示)
  // { title, messages, confirmLabel, cancelLabel, isError, onConfirm(確定時の処理) }
  dialog = null;
  // 勤務実績の備考のヒント({ text, style }。null は非表示)
  memoTooltip = null;
  clockTitle = '午後2時までは出勤、以降は退勤と見なされます。\n徹夜など日を跨る場合は使用しないでください。';

  @wire(CurrentPageReference)
  setPageReference(pageRef) {
    const reportId = pageRef?.state?.id;
    if (!pageRef || (reportId && reportId === this.reportId)) {
      return;
    }
    this.reportId = reportId;
    if (!getSessionKey()) {
      redirectToLogin(this);
      return;
    }
    if (!reportId) {
      this.errorMessage = '勤務表が指定されていません。';
      return;
    }
    this.loadReport();
  }

  // 初期表示(注意事項があればダイアログで表示する)
  async loadReport() {
    await this.callApex(() => this.fetchReport());
    if (this.messages.length > 0) {
      this.dialog = { title: '注意', messages: this.messages, confirmLabel: 'OK' };
    }
  }

  async fetchReport() {
    const data = await getReport({ sessionKey: getSessionKey(), reportId: this.reportId });
    this.report = data.report;
    this.isOwner = data.isOwner;
    this.worktimes = data.worktimes;
    this.isCurrentMonth = data.isCurrentMonth;
    this.isReadonly = data.isReadonly;
    this.canCancelComplete = data.canCancelComplete;
    this.isClosableMonth = data.isClosableMonth;
    this.messages = data.messages;
    this.hasReportFile = data.hasReportFile;
    this.reportFileName = data.reportFileName;
    this.isAuthenticated = true;
  }

  // 勤務表ファイル(月末締めで添付したExcel)をダウンロードする
  handleDownloadReport(event) {
    event.preventDefault();
    if (this.isLoading) {
      return;
    }
    this.callApex(async () => {
      const file = await getReportFile({ sessionKey: getSessionKey(), reportId: this.reportId });
      const link = document.createElement('a');
      link.href = `data:${file.contentType};base64,${file.content}`;
      link.download = file.fileName;
      link.click();
    });
  }

  get showPageError() {
    return !this.isAuthenticated && this.errorMessage;
  }

  get workHours() {
    const r = this.report;
    // 勤務開始・終了時間は HHmm
    const format = (time) => (time ? `${time.slice(0, 2)}:${time.slice(2, 4)}` : '');
    return `${format(r.WorkStart__c)}～${format(r.WorkEnd__c)}`;
  }

  get standardHours() {
    const r = this.report;
    return `${r.UndertimeWork__c ?? ''}h～${r.OvertimeWork__c ?? ''}h`;
  }

  get reportTo() {
    return this.report.Contact__r?.Account?.ReportTo__c;
  }

  get reportToMail() {
    return this.report.Contact__r?.Account?.ReportToMail__c;
  }

  get superiorName() {
    return this.report.Superior__r?.Name;
  }

  get statusDateTime() {
    return APPROVED_STATUSES.includes(this.report.Status__c)
      ? this.report.ApproveDateTime__c
      : this.report.ApplicationDateTime__c;
  }

  get totalWorkTime() {
    return Number(this.report.TotalWorkTime__c ?? 0).toFixed(1);
  }

  // 総労働時間が本月標準時間の範囲外の場合は赤字にする
  get totalWorkTimeClass() {
    const r = this.report;
    const total = Number(r.TotalWorkTime__c ?? 0);
    return total < Number(r.UndertimeWork__c ?? 0) || total > Number(r.OvertimeWork__c ?? 0)
      ? 'slds-text-color_error'
      : '';
  }

  get projects() {
    return this.joinFields(['ProjectName__c', 'ProjectName2__c', 'ProjectName3__c']);
  }

  get projectCodes() {
    return this.joinFields(['ProjectCode__c', 'ProjectCode2__c', 'ProjectCode3__c']);
  }

  get projectLabel() {
    return this.projects.slice(0, PROJECT_DISPLAY_LENGTH);
  }

  get projectCodeLabel() {
    return this.projectCodes.slice(0, PROJECT_DISPLAY_LENGTH);
  }

  joinFields(fields) {
    return fields
      .map((field) => this.report[field])
      .filter((value) => value)
      .join(';');
  }

  // 編集不可の勤務表、勤務実績がない場合は実績入力できない
  get worktimeInputDisabled() {
    return this.isLoading || this.isReadonly || !this.hasWorktimes;
  }

  handleWorktimeInput() {
    this[NavigationMixin.Navigate]({
      type: 'comm__namedPage',
      attributes: { name: WORKTIME_INPUT_PAGE },
      state: { id: this.reportId }
    });
  }

  // 作成完了以降の状況などで編集できない勤務表は、勤務表編集ボタンを押せない
  get editDisabled() {
    return this.isLoading || this.isReadonly;
  }

  // 月末締めは編集できる勤務表で、その月になってから押せる
  get completeDisabled() {
    return this.editDisabled || !this.isClosableMonth;
  }

  // カード右上のボタン(モバイルは先頭のボタンと▼メニューで表示する。name は押したときに呼ぶ処理)
  get headerActions() {
    return [
      {
        name: 'handleEditReport',
        label: '情報編集',
        title: '勤務条件・承認者・プロジェクトを編集します。',
        disabled: this.editDisabled
      },
      {
        name: 'handleWorktimeInput',
        label: '実績入力',
        title: '勤務実績(会社提出分)を入力します。',
        disabled: this.worktimeInputDisabled
      },
      { name: 'handleClockInOut', label: '打刻する', title: this.clockTitle, disabled: this.clockDisabled },
      // 作成完了(月末締め済)の場合は締め取消、それ以外は月末締めを表示する
      this.isCompleted
        ? {
            name: 'handleCancelComplete',
            label: '締め取消',
            title: '月末締めを取り消してドラフトに戻します。',
            disabled: this.cancelCompleteDisabled
          }
        : {
            name: 'handleComplete',
            label: '月末締め',
            title: '月末締めをすると編集ができなくなります。(その月になってから押せます)',
            disabled: this.completeDisabled
          }
    ];
  }

  handleHeaderAction(event) {
    this[event.detail.name]();
  }

  // 勤務表作成画面を編集モードで開く
  handleEditReport() {
    this[NavigationMixin.Navigate]({
      type: 'comm__namedPage',
      attributes: { name: CREATE_WORK_PAGE },
      state: { id: this.reportId, edit: '1' }
    });
  }

  get clockDisabled() {
    return this.isLoading || !this.isCurrentMonth || this.isReadonly;
  }

  // 勤務実績を前半・後半の2列に分けて表示する
  get worktimeRows() {
    const today = this.todayString();
    return this.worktimes.map((wt) => {
      // 備考ありのアイコンは休日など(土日祝・全休など作業時間0の日)のみ表示する。勤務日のコメントでは表示しない
      const hasMemo = !!wt.memo && (wt.isHoliday || !Number(wt.workHours));
      return {
        ...wt,
        dayLabel: wt.workDay?.replaceAll('-', '/'),
        hasMemo,
        rowClass: wt.workDay === today ? 'row-today' : '',
        weekClass: this.weekClass(wt),
        timeClass: wt.isSubmitCompany ? 'text-red' : '',
        // 作業時間は小数点以下2桁で表示する
        workHoursLabel: Number(wt.workHours ?? 0).toFixed(2)
      };
    });
  }

  get firstHalfRows() {
    return this.worktimeRows.slice(0, this.halfSize);
  }

  get secondHalfRows() {
    return this.worktimeRows.slice(this.halfSize);
  }

  // 日数が奇数の場合、右側の表が1行少なくなるため、来月1日の行(参考表示・グレー)を足して左右の高さをそろえる
  get nextMonthRow() {
    const lastDay = this.worktimes[this.worktimes.length - 1]?.workDay;
    if (this.worktimes.length % 2 === 0 || !lastDay) {
      return null;
    }
    // 月末の翌日 = 来月1日(タイムゾーンの影響を受けないようUTCで計算する)
    const [yyyy, mm, dd] = lastDay.split('-').map(Number);
    const next = new Date(Date.UTC(yyyy, mm - 1, dd + 1));
    const nextMm = `${next.getUTCMonth() + 1}`.padStart(2, '0');
    const nextDd = `${next.getUTCDate()}`.padStart(2, '0');
    return {
      dayLabel: `${next.getUTCFullYear()}/${nextMm}/${nextDd}`,
      week: '日月火水木金土'[next.getUTCDay()]
    };
  }

  get halfSize() {
    return Math.ceil(this.worktimes.length / 2);
  }

  get hasWorktimes() {
    return this.worktimes.length > 0;
  }

  // 備考ありのアイコンにマウスを乗せたとき、アイコンの上に備考のヒントを表示する
  handleMemoEnter(event) {
    const memo = event.currentTarget.dataset.memo;
    if (!memo) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    this.memoTooltip = {
      text: memo,
      // 吹き出しの下端をアイコンの上端に合わせ、吹き出しの矢印(左から約1.5rem)がアイコンを指すようにする
      // (高さは備考の行数で変わるため、CSSで自分の高さ分だけ上にずらす)
      style: `top: ${rect.top - 12}px; left: ${rect.left + rect.width / 2 - 24}px;`
    };
  }

  handleMemoLeave() {
    this.memoTooltip = null;
  }

  // 土曜は青、日祝は赤
  weekClass(wt) {
    if (!wt.isHoliday) {
      return '';
    }
    return wt.week === '土' ? 'text-blue' : 'text-red';
  }

  todayString() {
    const now = new Date();
    const mm = `${now.getMonth() + 1}`.padStart(2, '0');
    const dd = `${now.getDate()}`.padStart(2, '0');
    return `${now.getFullYear()}-${mm}-${dd}`;
  }

  // 月末締め(先に入力内容をチェックし、問題がなければ確認ダイアログを開く。エラーはダイアログで表示する)
  handleComplete() {
    this.callApex(async () => {
      const data = await getCompleteData({ sessionKey: getSessionKey(), reportId: this.reportId });
      this.dialog = {
        title: '月末締め',
        messages: [
          '勤務表を締めて作成完了にしますか？',
          '月末締めをすると、勤務表・勤務実績の編集ができなくなります。'
        ],
        confirmLabel: 'はい',
        cancelLabel: 'いいえ',
        onConfirm: () => this.completeReport(data)
      };
    });
  }

  // 処理結果ダイアログを開く(OKボタンのみ)
  openResultDialog(message, isError) {
    this.dialog = { title: isError ? 'エラー' : '完了', messages: message, confirmLabel: 'OK', isError };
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

  // 月末締め済(作成完了)の場合は締め取消ボタンを表示する
  get isCompleted() {
    return this.report.Status__c === '作成完了';
  }

  get cancelCompleteDisabled() {
    return this.isLoading || !this.canCancelComplete;
  }

  // 締め取消(ドラフトに戻す。成功後は勤務表を再取得し、編集できる状態で表示する)
  handleCancelComplete() {
    this.callApex(async () => {
      const message = await cancelCompleteReport({ sessionKey: getSessionKey(), reportId: this.reportId });
      await this.fetchReport();
      return message;
    });
  }

  // 月末締め(チェック済みのデータで勤務表ファイルを作成して添付する。成功後は勤務表を再取得し、編集不可の状態で表示する)
  // 確認中に他の画面で変更された場合に備え、completeReport でもサーバー側で再度チェックする
  completeReport(data) {
    this.callApex(async () => {
      const fileContent = await createWorkreportFile(this, data);
      const message = await completeReport({ sessionKey: getSessionKey(), reportId: this.reportId, fileContent });
      await this.fetchReport();
      return message;
    });
  }

  handleClockInOut() {
    this.callApex(async () => {
      const message = await clockInOut({ sessionKey: getSessionKey() });
      await this.fetchReport();
      return message;
    });
  }

  // Apex呼び出し共通処理(ローディング表示・エラー処理・セッション切れ時のログイン画面遷移)
  // action が返したメッセージは、ボタン押下の結果としてダイアログで表示する。
  // エラーは、画面表示後(ボタン押下時)はダイアログ、初期表示時は画面上部に表示する
  async callApex(action) {
    this.errorMessage = '';
    this.isLoading = true;
    let message;
    let errorMessage;
    try {
      message = await action();
    } catch (error) {
      if (isSessionInvalidError(error)) {
        redirectToLogin(this);
        return;
      }
      errorMessage = error?.body?.message || SYSTEM_ERROR_MESSAGE;
    } finally {
      this.isLoading = false;
    }
    if (errorMessage) {
      if (this.isAuthenticated) {
        this.openResultDialog(errorMessage, true);
      } else {
        this.errorMessage = errorMessage;
      }
    } else if (message) {
      this.openResultDialog(message, false);
    }
  }
}
