// Formato de nombres para incidencias (se usa en el servidor y en el cliente). Función pura.

/** "Nombre (Rol)", sin repetir el rol si el nombre ya lo trae. */
export const withRole = (name: string, role: string) => (!role || name.includes(`(${role})`) ? name : `${name} (${role})`)
