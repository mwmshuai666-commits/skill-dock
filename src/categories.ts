export const skillCategories = {
  office: { label: '办公效率', color: '#9ebdff' },
  desktop: { label: '电脑管家', color: '#81decc' },
  content: { label: '内容创作', color: '#ceaafb' },
  finance: { label: '理财投资', color: '#f1c789' },
  career: { label: '校园/招聘', color: '#f3aabd' },
  development: { label: '开发测试', color: '#8dd7f3' },
  data: { label: '数据分析', color: '#a9df99' },
  other: { label: '其他', color: '#c6c4d3' },
} as const

export type SkillCategory = keyof typeof skillCategories
export type CategoryFilter = SkillCategory | 'all'
export const categoryIds = Object.keys(skillCategories) as SkillCategory[]

const categoryRules: [Exclude<SkillCategory, 'other'>, RegExp][] = [
  ['finance', /理财|投资|股票|基金|财报|估值|\b(?:finance|financial|invest(?:ing|ment)?|stocks?|portfolio|valuation|trading|budget(?:ing)?)\b/i],
  ['career', /招聘|求职|面试|简历|校园|学习辅导|备考|\b(?:resume|résumé|curriculum vitae|job search|career|interview|hiring|recruit(?:ing|ment)?|campus|study guide|tutoring)\b/i],
  ['desktop', /电脑管家|电脑管理|文件管理|文件整理|本地文件|系统维护|磁盘|文件夹|桌面自动化|\b(?:file (?:manager|organization|cleanup|organizer|renamer)|bulk rename|disk|backup|desktop automation|filesystem|shell scripting|system maintenance)\b/i],
  ['content', /创作|文案|营销|设计|视频|音频|图片|绘图|海报|演示文稿|\b(?:design|branding|copywriting|marketing|video|audio|podcast|image|canvas|illustration|photo|slides|pptx|presentation|social media)\b/i],
  ['data', /数据分析|统计|电子表格|可视化|数据清洗|数据集|\b(?:analytics|data analysis|data science|dataset|spreadsheet|xlsx|csv|sql|statistics|chart|data visuali[sz]ation)\b/i],
  ['development', /开发|编程|代码|测试|调试|部署|前端|后端|\b(?:coding|developer|programming|debug(?:ger|ging)?|testing|git|typescript|python|ci cd|docker|frontend|backend|api|skill creator)\b/i],
  ['office', /办公|文档|会议|笔记|任务整理|邮件|日历|知识库|\b(?:office|productivity|document|docx|pdf|meeting|notes|summari[sz]\w*|email|calendar|task management|workflow)\b/i],
]

export function categoryFor(skill: { name: string; title: string; description: string }): SkillCategory {
  const name = (skill.name + ' ' + skill.title).replace(/[-_/]+/g, ' ')
  return categoryRules.find(([, rule]) => rule.test(name))?.[0]
    ?? categoryRules.find(([, rule]) => rule.test(skill.description))?.[0]
    ?? 'other'
}
