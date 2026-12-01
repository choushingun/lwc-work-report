/**
 * 機能名 : 履歴書の技術経験画面(resumeSkill)のコントローラー
 *
 * ログイン社員の履歴情報(Resume__c)の技術経験の参照・保存を行う(画面で明細の追加・削除のたびに保存する)。
 * 技術経験は分類(OS・データベース・開発言語＆ツール・Salesforce)ごとに、名称と経験レベル(グローバル値セット SkillOption：◎・〇・△・×)の
 * 組を画面で自由に追加し、JSONにして技術経験(Skills__c)に保存する。
 *   {"os":[{"name":"Windows","level":"◎"}],"database":[...],"language":[...],"other":[...]}
 * 社員の履歴情報がない場合は、保存時に作成する。
 * データアクセスはオブジェクトごとのDAOクラス(without sharing)で行う。
 */
public class ResumeSkillController {
  private static final Integer NAME_MAX_LENGTH = 50;

  // 技術経験の分類(JSONのキー・表示名。画面の表示順。other は表示名を「Salesforce」にした分類(キーは保存済みのJSONに合わせて変えない))
  private static final List<String> SECTION_KEYS = new List<String>{ 'os', 'database', 'language', 'other' };
  private static final Map<String, String> SECTION_LABELS = new Map<String, String>{
    'os' => 'OS',
    'language' => '開発言語＆ツール',
    'database' => 'データベース',
    'other' => 'Salesforce'
  };

  // 名称の候補(分類のキー → 候補。画面で選択するか手入力する。Salesforce関連は other(Salesforce)にのみ置く)
  private static final Map<String, List<String>> SUGGESTIONS = new Map<String, List<String>>{
    'os' => new List<String>{
      'Windows',
      'Windows Server',
      'macOS',
      'Linux',
      'Unix',
      'Red Hat Enterprise Linux',
      'CentOS',
      'Ubuntu',
      'AIX',
      'Solaris',
      'iOS',
      'Android',
      'DOS'
    },
    'language' => new List<String>{
      'Java',
      'Java Servlet',
      'JSP',
      'JavaScript',
      'TypeScript',
      'HTML/CSS',
      'XML',
      'Python',
      'PHP',
      'Ruby',
      'Perl',
      'C',
      'C++',
      'C#',
      'VC++',
      'VB/VBA',
      'VB.NET',
      'VBScript',
      'ASP',
      'ASP.NET',
      'Go',
      'Kotlin',
      'Swift',
      'Scala',
      'COBOL',
      'PL/SQL',
      'SQL',
      'Shell',
      'PowerShell',
      'ActionScript',
      'AJAX',
      'jQuery',
      'PowerBuilder',
      'SAP',
      'Siebel',
      'Oracle EBS',
      'Spring',
      'Spring Boot',
      'Struts',
      'Hibernate',
      'MyBatis',
      'JSF',
      'Swing',
      'React',
      'Redux',
      'Vue.js',
      'Angular',
      'Node.js',
      '.NET',
      'Apache',
      'Tomcat',
      'IIS',
      'WebLogic',
      'WebSphere',
      'JBoss',
      'Nginx',
      'AWS',
      'Azure',
      'Google Cloud',
      'Docker',
      'Kubernetes',
      'Git',
      'GitHub',
      'Jenkins',
      'Eclipse',
      'Visual Studio',
      'VS Code',
      'IntelliJ IDEA',
      'PL/SQL Developer',
      'A5:SQL Mk-2',
      'Sublime Text',
      'UltraEdit'
    },
    'database' => new List<String>{
      'Oracle',
      'SQL Server',
      'MySQL',
      'PostgreSQL',
      'DB2',
      'SQLite',
      'MariaDB',
      'MongoDB',
      'Redis',
      'DynamoDB',
      'Microsoft Access'
    },
    'other' => new List<String>{
      'Apex',
      'Visualforce',
      'LWC',
      'Aura',
      'フロー',
      'データローダー',
      'Agentforce',
      'Sales Cloud',
      'Service Cloud',
      'CPQ',
      'SOQL(SOSL)',
      'REST API / SOAP API',
      'Apex Callout',
      'DevOps',
      'Redux',
      'Experience Cloud',
      'Live Agent',
      'Heroku',
      'Jest'
    }
  };

  // 技術経験(画面との受け渡し用)
  public class SkillData {
    @AuraEnabled
    public List<Section> sections;
    // 経験レベルの選択肢(◎・〇・△・×)
    @AuraEnabled
    public List<Option> options;
  }

  // 技術経験の分類(key は JSONのキー)
  public class Section {
    @AuraEnabled
    public String key { get; set; }
    @AuraEnabled
    public String label { get; set; }
    @AuraEnabled
    public List<Item> items { get; set; }
    // 名称の候補(取得時のみ)
    @AuraEnabled
    public List<String> suggestions { get; set; }
  }

  // 技術経験の項目(名称と経験レベル)
  public class Item {
    @AuraEnabled
    public String name { get; set; }
    @AuraEnabled
    public String level { get; set; }
  }

  // 選択肢(画面のコンボボックス用)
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

  // 技術経験取得(履歴情報がない場合は分類のみで項目なし)
  @AuraEnabled
  public static SkillData getSkill(String sessionKey) {
    Id contactId = WorkreportSession.getContactId(sessionKey);
    List<Resume__c> resumes = ResumeDao.getListByContact(contactId, new List<String>{ 'Skills__c' });
    Resume__c resume = resumes.isEmpty() ? new Resume__c() : resumes[0];

    SkillData data = new SkillData();
    data.sections = parseSkills(resume.Skills__c);
    data.options = getOptions();
    return data;
  }

  // 技術経験保存(画面で明細を1件保存・削除するたびに、保存済みの全明細へ反映した結果を受け取って保存する)
  // sections : 分類ごとの明細(名称・経験レベルとも未入力の明細は保存しない)
  @AuraEnabled
  public static String saveSkill(String sessionKey, List<Section> sections) {
    Id contactId = WorkreportSession.getContactId(sessionKey);
    String skillsJson = toJson(validateSections(sections));
    if (skillsJson.length() > Resume__c.Skills__c.getDescribe().getLength()) {
      throw createException('技術経験の件数が多すぎます。明細を減らしてください。');
    }
    Resume__c resume = getOrNewResume(contactId);
    resume.Skills__c = skillsJson;
    upsertResume(resume);
    return '技術経験を保存しました。';
  }

  private static void upsertResume(Resume__c resume) {
    try {
      ResumeDao.upsertResume(resume);
    } catch (DmlException e) {
      throw createException(e.getDmlMessage(0));
    }
  }

  // 画面の入力を確認し、分類のキー → 項目 にする(定義した分類のみ。未入力の項目は除く)
  private static Map<String, List<Item>> validateSections(List<Section> sections) {
    Set<String> optionValues = new Set<String>();
    for (Option option : getOptions()) {
      optionValues.add(option.value);
    }
    Map<String, List<Item>> result = new Map<String, List<Item>>();
    for (String key : SECTION_KEYS) {
      result.put(key, new List<Item>());
    }
    for (Section section : sections ?? new List<Section>()) {
      if (section == null || !result.containsKey(section.key)) {
        continue;
      }
      String label = SECTION_LABELS.get(section.key);
      Set<String> names = new Set<String>();
      for (Item item : section.items ?? new List<Item>()) {
        String name = item?.name?.trim();
        String level = item?.level;
        if (String.isBlank(name) && String.isBlank(level)) {
          continue;
        }
        if (String.isBlank(name)) {
          throw createException(label + 'の名称を入力してください。');
        }
        if (name.length() > NAME_MAX_LENGTH) {
          throw createException(label + 'の名称は' + NAME_MAX_LENGTH + '文字以内で入力してください。');
        }
        if (String.isBlank(level) || !optionValues.contains(level)) {
          throw createException(label + 'の「' + name + '」の経験を選択してください。');
        }
        if (!names.add(name.toLowerCase())) {
          throw createException(label + 'の「' + name + '」が重複しています。');
        }
        Item value = new Item();
        value.name = name;
        value.level = level;
        result.get(section.key).add(value);
      }
    }
    return result;
  }

  // 保存したJSONを分類ごとの項目にする(JSONにない分類は項目なし。読めないJSONはすべて項目なし)
  private static List<Section> parseSkills(String skillsJson) {
    Map<String, Object> values = new Map<String, Object>();
    if (String.isNotBlank(skillsJson)) {
      try {
        values = (Map<String, Object>) JSON.deserializeUntyped(skillsJson);
      } catch (Exception e) {
        values = new Map<String, Object>();
      }
    }
    List<Section> sections = new List<Section>();
    for (String key : SECTION_KEYS) {
      Section section = new Section();
      section.key = key;
      section.label = SECTION_LABELS.get(key);
      section.suggestions = SUGGESTIONS.get(key);
      section.items = new List<Item>();
      Object rawItems = values.get(key);
      if (rawItems instanceof List<Object>) {
        for (Object rawItem : (List<Object>) rawItems) {
          if (rawItem instanceof Map<String, Object>) {
            Map<String, Object> itemValues = (Map<String, Object>) rawItem;
            Item item = new Item();
            item.name = (String) itemValues.get('name');
            item.level = (String) itemValues.get('level');
            section.items.add(item);
          }
        }
      }
      sections.add(section);
    }
    return sections;
  }

  // 分類のキー → 項目 をJSONにする(分類は画面の表示順、項目は入力順)
  private static String toJson(Map<String, List<Item>> skills) {
    JSONGenerator generator = JSON.createGenerator(false);
    generator.writeStartObject();
    for (String key : SECTION_KEYS) {
      generator.writeFieldName(key);
      generator.writeStartArray();
      for (Item item : skills.get(key)) {
        generator.writeStartObject();
        generator.writeStringField('name', item.name);
        generator.writeStringField('level', item.level);
        generator.writeEndObject();
      }
      generator.writeEndArray();
    }
    generator.writeEndObject();
    return generator.getAsString();
  }

  // 社員の履歴情報(ない場合は社員名で新しく作る)
  private static Resume__c getOrNewResume(Id contactId) {
    List<Resume__c> resumes = ResumeDao.getListByContact(contactId);
    if (!resumes.isEmpty()) {
      return resumes[0];
    }
    List<Contact> contacts = ContactDao.getHeaderListById(contactId);
    if (contacts.isEmpty()) {
      throw createException('社員情報が見つかりません。');
    }
    return new Resume__c(Contact__c = contactId, Name = contacts[0].Name);
  }

  // 経験レベルの選択肢(グローバル値セット SkillOption の有効な値。日本語能力の項目から取得する)
  private static List<Option> getOptions() {
    List<Option> options = new List<Option>();
    for (Schema.PicklistEntry entry : Resume__c.Japanese_DailyConversation__c.getDescribe().getPicklistValues()) {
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
