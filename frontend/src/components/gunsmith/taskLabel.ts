import { searchMatcher } from '../common/searchMatch'
import type { GunsmithTask } from '../../api/client'

type NamedTask = Pick<GunsmithTask, 'task_name' | 'weapon_name' | 'weapon_short_name'>

function namesWeapon(taskName: string, shortName: string): boolean {
  if (searchMatcher(shortName)(taskName)) return true
  const model = /^M(\d+)$/i.exec(shortName)?.[1]
  return model !== undefined && new RegExp(`(?:Model\\p{L}*|모델)\\s*${model}(?!\\d)`, 'iu').test(taskName)
}

export function taskLabel(task: NamedTask): string {
  const weapon = task.weapon_short_name || task.weapon_name
  return namesWeapon(task.task_name, weapon) ? task.task_name : `${task.task_name} · ${weapon}`
}

export const taskMatches = (task: NamedTask, query: string): boolean => searchMatcher(query)(task.task_name, task.weapon_name, task.weapon_short_name)
