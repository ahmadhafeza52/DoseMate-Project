
export function rolesFor(groups) {
  const names = Array.isArray(groups) ? groups.map(group => String(group).toLowerCase()) : []
  return { admin:names.includes('admin') }
}
