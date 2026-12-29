function copyThroughSelection(text: string): boolean {
  const field = document.createElement('textarea')
  field.value = text
  field.style.position = 'fixed'
  field.style.left = '-9999px'
  document.body.appendChild(field)
  field.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    field.remove()
  }
}

/** A page served over plain HTTP has no `navigator.clipboard`, so it copies through a selection. */
export async function copyText(text: string): Promise<boolean> {
  return await navigator.clipboard?.writeText(text).then(() => true, () => false) || copyThroughSelection(text)
}
