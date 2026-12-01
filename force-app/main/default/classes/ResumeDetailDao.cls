/**
 * 機能名 : 履歴詳細(ResumeDetail__c)のデータアクセス
 *
 * ゲストユーザーは共有上参照できないため、without sharing かつシステムモードで実行する。
 * 呼び出し元で必ずログイン社員(Contact)の履歴詳細に絞り込むこと。
 */
public without sharing class ResumeDetailDao {
  // 社員の履歴詳細一覧(新しい作業期間順。開始年月は yyyyMM のため文字列の順で並べられる)
  public static List<ResumeDetail__c> getListByContact(Id contactId) {
    return [
      SELECT Id, WorkPeriod__c, Role__c, IndustryType__c, Subject__c
      FROM ResumeDetail__c
      WHERE Resume__r.Contact__c = :contactId
      WITH SYSTEM_MODE
      ORDER BY StartYearMonth__c DESC
    ];
  }

  // 社員の履歴詳細をIdで取得する(入力項目をすべて取得する。他の社員の履歴詳細は取得しない)
  public static List<ResumeDetail__c> getListById(Id detailId, Id contactId) {
    return [
      SELECT
        Id,
        Resume__c,
        StartYearMonth__c,
        EndYearMonth__c,
        Role__c,
        IndustryType__c,
        Subject__c,
        WorkRange__c,
        Environment__c,
        Database__c,
        LanguageTool1__c,
        LanguageTool2__c,
        LanguageTool3__c,
        LanguageTool4__c,
        LanguageTool5__c,
        LanguageTool6__c
      FROM ResumeDetail__c
      WHERE Id = :detailId AND Resume__r.Contact__c = :contactId
      WITH SYSTEM_MODE
    ];
  }

  // 社員の履歴詳細(履歴書出力用。新しい作業期間順(開始年月が同じ場合は終了年月が空の現在の案件を先)で入力項目をすべて取得する)
  public static List<ResumeDetail__c> getExportListByContact(Id contactId) {
    return [
      SELECT
        Id,
        StartYearMonth__c,
        EndYearMonth__c,
        Role__c,
        IndustryType__c,
        Subject__c,
        WorkRange__c,
        Environment__c,
        Database__c,
        LanguageTool1__c,
        LanguageTool2__c,
        LanguageTool3__c,
        LanguageTool4__c,
        LanguageTool5__c,
        LanguageTool6__c
      FROM ResumeDetail__c
      WHERE Resume__r.Contact__c = :contactId
      WITH SYSTEM_MODE
      ORDER BY StartYearMonth__c DESC, EndYearMonth__c DESC NULLS FIRST
    ];
  }

  public static void upsertDetail(ResumeDetail__c detail) {
    upsert as system detail;
  }

  public static void deleteDetails(List<ResumeDetail__c> details) {
    if (!details.isEmpty()) {
      delete as system details;
    }
  }
}
