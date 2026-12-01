/**
 * 機能名 : 履歴書画面(resume)のコントローラー
 *
 * WorkreportSessionでセッションキーから社員(Contact)を特定し、履歴詳細の一覧取得・参照・保存・削除を行う。
 * 履歴詳細の作成・編集・複製は画面のダイアログで行う(複製は複製元の内容を初期値にした新規作成)。
 * 社員の履歴情報(Resume__c)がない場合は、履歴詳細の保存時に作成する。
 * データアクセスはオブジェクトごとのDAOクラス(without sharing)で行う。
 */
public class ResumeController {
  // テキスト項目の最大文字数(項目定義と同じ)
  private static final Integer SHORT_TEXT_MAX_LENGTH = 20;
  private static final Integer ENVIRONMENT_MAX_LENGTH = 50;
  private static final Integer SUBJECT_MAX_LENGTH = 255;
  // 開始年月・終了年月の形式(yyyyMM)
  private static final Pattern YEAR_MONTH_PATTERN = Pattern.compile('^[0-9]{4}(0[1-9]|1[0-2])$');

  // 履歴詳細(画面との受け渡し用。id が null の場合は新規作成)
  public class DetailData {
    @AuraEnabled
    public Id id { get; set; }
    // 開始年月・終了年月(yyyyMM)
    @AuraEnabled
    public String startYearMonth { get; set; }
    @AuraEnabled
    public String endYearMonth { get; set; }
    @AuraEnabled
    public String industryType { get; set; }
    @AuraEnabled
    public String subject { get; set; }
    @AuraEnabled
    public String role { get; set; }
    // 運用環境
    @AuraEnabled
    public String environment { get; set; }
    // DB
    @AuraEnabled
    public String db { get; set; }
    // 言語・ツール1～6
    @AuraEnabled
    public List<String> languageTools { get; set; }
    // 作業範囲(複数選択リストの選択値)
    @AuraEnabled
    public List<String> workRanges { get; set; }
    // 担当の選択肢(取得時のみ)
    @AuraEnabled
    public List<Option> roleOptions { get; set; }
    // 作業範囲の選択肢(取得時のみ)
    @AuraEnabled
    public List<Option> workRangeOptions { get; set; }
  }

  // 選択肢(画面のコンボボックス・チェックボックス用)
  public class Option {
    @AuraEnabled
    public String label;
    @AuraEnabled
    public String value;

    public Option(String label, String value) {
      this.label = label;
      this.value = value;
    }
  }

  // 履歴書出力用のデータ(画面で履歴書ファイル(Excel)を作成する。各入力画面の取得結果をまとめて返す)
  public class ExportData {
    @AuraEnabled
    public ResumeContactInfoController.ContactInfo contactInfo;
    @AuraEnabled
    public ResumeSkillController.SkillData skill;
    @AuraEnabled
    public ResumeProjectController.ProjectData project;
    @AuraEnabled
    public ResumeEducationController.EducationData education;
    // 履歴詳細(新しい作業期間順)
    @AuraEnabled
    public List<ResumeDetail__c> details;
    // 作業範囲の選択肢(履歴詳細の作業範囲の列見出し)
    @AuraEnabled
    public List<Option> workRangeOptions;
  }

  // 履歴書出力用のデータ取得
  @AuraEnabled
  public static ExportData getExportData(String sessionKey) {
    Id contactId = WorkreportSession.getContactId(sessionKey);
    ExportData data = new ExportData();
    data.contactInfo = ResumeContactInfoController.getContactInfo(sessionKey);
    data.skill = ResumeSkillController.getSkill(sessionKey);
    data.project = ResumeProjectController.getProject(sessionKey);
    data.education = ResumeEducationController.getEducation(sessionKey);
    data.details = ResumeDetailDao.getExportListByContact(contactId);
    data.workRangeOptions = getOptions(ResumeDetail__c.WorkRange__c.getDescribe());
    return data;
  }

  // 履歴詳細一覧取得
  @AuraEnabled
  public static List<ResumeDetail__c> getDetails(String sessionKey) {
    Id contactId = WorkreportSession.getContactId(sessionKey);
    return ResumeDetailDao.getListByContact(contactId);
  }

  // 履歴詳細取得(detailId が null の場合は未入力の新規。選択肢も返す)
  @AuraEnabled
  public static DetailData getDetail(String sessionKey, Id detailId) {
    Id contactId = WorkreportSession.getContactId(sessionKey);
    ResumeDetail__c detail = new ResumeDetail__c();
    if (detailId != null) {
      detail = getOwnDetail(detailId, contactId);
    }

    DetailData data = new DetailData();
    data.id = detail.Id;
    data.startYearMonth = detail.StartYearMonth__c;
    data.endYearMonth = detail.EndYearMonth__c;
    data.industryType = detail.IndustryType__c;
    data.subject = detail.Subject__c;
    data.role = detail.Role__c;
    data.environment = detail.Environment__c;
    data.db = detail.Database__c;
    data.languageTools = new List<String>{
      detail.LanguageTool1__c,
      detail.LanguageTool2__c,
      detail.LanguageTool3__c,
      detail.LanguageTool4__c,
      detail.LanguageTool5__c,
      detail.LanguageTool6__c
    };
    data.workRanges = String.isBlank(detail.WorkRange__c) ? new List<String>() : detail.WorkRange__c.split(';');
    data.roleOptions = getOptions(ResumeDetail__c.Role__c.getDescribe());
    data.workRangeOptions = getOptions(ResumeDetail__c.WorkRange__c.getDescribe());
    return data;
  }

  // 履歴詳細保存(id が null の場合は新規作成)
  @AuraEnabled
  public static String saveDetail(String sessionKey, DetailData data) {
    Id contactId = WorkreportSession.getContactId(sessionKey);
    if (data == null) {
      throw createException('履歴詳細を入力してください。');
    }
    String startYearMonth = yearMonth(data.startYearMonth, '開始年月');
    String endYearMonth = yearMonth(data.endYearMonth, '終了年月');
    if (startYearMonth == null) {
      throw createException('開始年月を入力してください。');
    }
    // yyyyMM は文字列のまま比べられる
    if (endYearMonth != null && endYearMonth < startYearMonth) {
      throw createException('終了年月は開始年月以降の年月を入力してください。');
    }

    ResumeDetail__c detail;
    if (data.id != null) {
      detail = getOwnDetail(data.id, contactId);
    } else {
      detail = new ResumeDetail__c(Resume__c = getOrCreateResumeId(contactId));
    }
    detail.StartYearMonth__c = startYearMonth;
    detail.EndYearMonth__c = endYearMonth;
    detail.IndustryType__c = optionalText(data.industryType, '業種', SHORT_TEXT_MAX_LENGTH);
    detail.Subject__c = optionalText(data.subject, 'システム名', SUBJECT_MAX_LENGTH);
    detail.Role__c = getRoleValue(data.role);
    detail.Environment__c = optionalText(data.environment, '運用環境', ENVIRONMENT_MAX_LENGTH);
    detail.Database__c = optionalText(data.db, 'DB', ENVIRONMENT_MAX_LENGTH);
    // 言語・ツール1～6は、未入力の欄を詰めて前から順に保存する
    List<String> items = getLanguageToolItems(data);
    detail.LanguageTool1__c = itemAt(items, 0);
    detail.LanguageTool2__c = itemAt(items, 1);
    detail.LanguageTool3__c = itemAt(items, 2);
    detail.LanguageTool4__c = itemAt(items, 3);
    detail.LanguageTool5__c = itemAt(items, 4);
    detail.LanguageTool6__c = itemAt(items, 5);
    detail.WorkRange__c = getWorkRangeValue(data.workRanges);

    try {
      ResumeDetailDao.upsertDetail(detail);
    } catch (DmlException e) {
      throw createException(e.getDmlMessage(0));
    }
    return '履歴詳細を保存しました。';
  }

  // 履歴詳細削除(既に削除されている場合は何もしない)
  @AuraEnabled
  public static void deleteDetail(String sessionKey, Id detailId) {
    Id contactId = WorkreportSession.getContactId(sessionKey);
    ResumeDetailDao.deleteDetails(ResumeDetailDao.getListById(detailId, contactId));
  }

  // ログイン社員の履歴詳細(他の社員の履歴詳細・削除済みの場合はエラー)
  private static ResumeDetail__c getOwnDetail(Id detailId, Id contactId) {
    List<ResumeDetail__c> details = ResumeDetailDao.getListById(detailId, contactId);
    if (details.isEmpty()) {
      throw createException('履歴詳細が見つかりません。画面を再表示してください。');
    }
    return details[0];
  }

  // 社員の履歴情報のId(ない場合は社員名で作成する)
  private static Id getOrCreateResumeId(Id contactId) {
    List<Resume__c> resumes = ResumeDao.getListByContact(contactId);
    if (!resumes.isEmpty()) {
      return resumes[0].Id;
    }
    List<Contact> contacts = ContactDao.getHeaderListById(contactId);
    if (contacts.isEmpty()) {
      throw createException('社員情報が見つかりません。');
    }
    Resume__c resume = new Resume__c(Contact__c = contactId, Name = contacts[0].Name);
    ResumeDao.upsertResume(resume);
    return resume.Id;
  }

  // 担当の保存値(選択肢にない値はエラー、未選択は null)
  private static String getRoleValue(String value) {
    if (String.isBlank(value)) {
      return null;
    }
    for (Option option : getOptions(ResumeDetail__c.Role__c.getDescribe())) {
      if (option.value == value) {
        return value;
      }
    }
    throw createException('担当を選択し直してください。');
  }

  // 作業範囲の保存値(選択肢の順に「;」でつなぐ。選択肢にない値はエラー、未選択は null)
  private static String getWorkRangeValue(List<String> values) {
    Set<String> selected = new Set<String>(values ?? new List<String>());
    selected.remove(null);
    selected.remove('');
    List<String> result = new List<String>();
    for (Option option : getOptions(ResumeDetail__c.WorkRange__c.getDescribe())) {
      if (selected.remove(option.value)) {
        result.add(option.value);
      }
    }
    if (!selected.isEmpty()) {
      throw createException('作業範囲を選択し直してください。');
    }
    return result.isEmpty() ? null : String.join(result, ';');
  }

  // 言語・ツール1～6のうち入力のある値(入力欄の順。文字数は入力欄の番号で確認する)
  private static List<String> getLanguageToolItems(DetailData data) {
    List<String> values = data.languageTools ?? new List<String>();
    List<String> items = new List<String>();
    for (Integer i = 0; i < 6; i++) {
      String value = optionalText(itemAt(values, i), '言語・ツール' + (i + 1), SHORT_TEXT_MAX_LENGTH);
      if (value != null) {
        items.add(value);
      }
    }
    return items;
  }

  private static String itemAt(List<String> values, Integer index) {
    return index < values.size() ? values[index] : null;
  }

  // 年月(yyyyMM。未入力は null、形式が違う場合はエラー)
  private static String yearMonth(String value, String label) {
    String text = value?.trim();
    if (String.isBlank(text)) {
      return null;
    }
    if (!YEAR_MONTH_PATTERN.matcher(text).matches()) {
      throw createException(label + 'は年月(例：2020/04)で入力してください。');
    }
    return text;
  }

  // 任意の文字列(前後の空白を除いて、未入力は null。文字数超過はエラー)
  private static String optionalText(String value, String label, Integer maxLength) {
    String text = value?.trim();
    if (String.isBlank(text)) {
      return null;
    }
    if (text.length() > maxLength) {
      throw createException(label + 'は' + maxLength + '文字以内で入力してください。');
    }
    return text;
  }

  // 選択リストの有効な値
  private static List<Option> getOptions(Schema.DescribeFieldResult field) {
    List<Option> options = new List<Option>();
    for (Schema.PicklistEntry entry : field.getPicklistValues()) {
      if (entry.isActive()) {
        options.add(new Option(entry.getLabel(), entry.getValue()));
      }
    }
    return options;
  }

  private static AuraHandledException createException(String message) {
    AuraHandledException e = new AuraHandledException(message);
    e.setMessage(message);
    return e;
  }
}
