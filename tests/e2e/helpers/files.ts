import type { Locator } from '@playwright/test'

type Files = Parameters<Locator['setInputFiles']>[0]

/**
 * Elige archivos en un <input type="file"> cuando React ya lo hidrató. En `npm start` el evento
 * "load" llega antes de que termine la hidratación; un setInputFiles en ese momento dispara un
 * "change" que React no escucha todavía y la vista previa o el botón "Subir" nunca aparecen.
 * React deja en el nodo hidratado una propiedad interna que empieza con "__reactProps".
 */
export async function setFiles(input: Locator, files: Files): Promise<void> {
  await input.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const ready = () => Object.keys(el).some((k) => k.startsWith('__reactProps'))
        if (ready()) return resolve()
        const id = setInterval(() => ready() && (clearInterval(id), resolve()), 50)
      })
  )
  await input.setInputFiles(files)
}
