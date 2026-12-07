export const skillCategories = {
  integrations: { label: '集成', color: '#8ad7ed' },
  automation: { label: '自动化', color: '#f2c98d' },
  research: { label: '研究', color: '#addb9a' },
  development: { label: '开发', color: '#8abdf4' },
  productivity: { label: '办公效率', color: '#b1baff' },
  communication: { label: '沟通', color: '#f0abc7' },
  creative: { label: '创意', color: '#ceaafb' },
  knowledge: { label: '知识', color: '#89d4c4' },
  agents: { label: '智能体', color: '#bfa7ee' },
  operations: { label: '运维', color: '#96d7ed' },
  security: { label: '安全', color: '#f2b3a8' },
  finance: { label: '金融', color: '#f1c789' },
  lifestyle: { label: '生活', color: '#c0de8c' },
  other: { label: '其他', color: '#c6c4d3' },
} as const

export type SkillCategory = keyof typeof skillCategories
export type CategoryFilter = SkillCategory | 'all'
export const categoryIds = Object.keys(skillCategories) as SkillCategory[]

interface CategorizedSkill {
  name: string
  title: string
  description: string
  categories?: string[]
}

const categoryRules: [Exclude<SkillCategory, 'other'>, RegExp][] = [
  ['finance', /金融|理财|投资|股票|基金|财报|估值|\b(?:finance|financial|invest(?:ing|ment)?|stocks?|portfolio|valuation|trading|budget(?:ing)?|crypto)\b/i],
  ['security', /安全|审计|漏洞|权限检查|\b(?:security|audit|vulnerabilit\w*|privacy|forensics|secret scan|defensive)\b/i],
  ['communication', /沟通|邮件|聊天|会议通知|\b(?:communications?|mail|emails?|slack|discord|outlook|gmail|telegram|messaging)\b/i],
  ['creative', /创作|文案|设计|视频|音频|绘图|海报|演示文稿|\b(?:design|branding|copywriting|marketing|video|audio|podcast|image|canvas|illustration|photo|slides|pptx|presentation|animation)\b/i],
  ['agents', /智能体|元技能|技能搜索|技能制作|\b(?:agents?|skills toolkit|skill creator|find skills|skill vetter|openclaw|claude code|codex)\b/i],
  ['integrations', /集成|连接器|第三方接入|\b(?:integrations?|connector|mcp|oauth|webhook|google workspace)\b/i],
  ['operations', /运维|服务器|系统管理|文件管理|磁盘|备份|容器|监控|\b(?:devops|operations|kubernetes|docker|backup|observability|monitoring|system administration|filesystem|server management|file manager)\b/i],
  ['research', /调研|研究|数据分析|统计|论文|\b(?:research|literature|science|analytics|data analysis|dataset|statistics|search|web fetch)\b/i],
  ['automation', /自动化|定时|批量|工作流|\b(?:automa\w*|workflows?|rpa|n8n|scheduled|cron|batch processing)\b/i],
  ['development', /开发|编程|代码|测试|调试|前端|后端|\b(?:coding|code|developers?|programming|debug\w*|testing|git|typescript|python|frontend|backend|sdk|review)\b/i],
  ['knowledge', /知识库|知识管理|记忆|笔记|检索增强|\b(?:knowledge|memory|rag|retrieval|obsidian|notes?|documentation|learning)\b/i],
  ['lifestyle', /生活|旅游|天气|音乐|健康|健身|菜谱|招聘|求职|校园|\b(?:lifestyle|travel|weather|recipe|fitness|hobbies?|career|resume|recruitment|maps|shopping|sports)\b/i],
  ['productivity', /效率|办公|文档|会议|计划|整理|日历|电子表格|\b(?:office|productivity|documents?|docx|pdf|meeting|calendar|spreadsheet|xlsx|csv|tasks?|summari[sz]\w*)\b/i],
]

function nativeCategories(skill: CategorizedSkill) {
  return (skill.categories ?? []).filter((id): id is SkillCategory => Object.hasOwn(skillCategories, id))
}

export function categoryFor(skill: CategorizedSkill): SkillCategory {
  const native = nativeCategories(skill)
  const name = (skill.name + ' ' + skill.title).replace(/[-_/]+/g, ' ')
  return native[0] ?? categoryRules.find(([, rule]) => rule.test(name))?.[0]
    ?? categoryRules.find(([, rule]) => rule.test(skill.description))?.[0] ?? 'other'
}

export function matchesCategory(skill: CategorizedSkill, category: CategoryFilter) {
  return category === 'all' || nativeCategories(skill).includes(category) || categoryFor(skill) === category
}
