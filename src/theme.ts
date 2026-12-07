import type { InjectionKey, Ref } from 'vue'

export const defaultThemeColor = '#aa91f1'
export const themeColorKey: InjectionKey<Readonly<Ref<string>>> = Symbol('theme color')
