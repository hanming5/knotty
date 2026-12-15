import { useServices } from '../services'
import { useStore } from '../store'
import { Button } from '../system/components'

/** Beside «Descargar mi diseño» in a loss notice: closes the question and opens «Mis muebles» to save the open design first. */
export function SaveFirst({ onLeave }: { onLeave: () => void }) {
  const { library } = useServices()
  const openLibrary = useStore((s) => s.openLibrary)
  if (!library.available) return null
  return (
    <Button
      variant="secondary"
      onClick={() => {
        onLeave()
        openLibrary(true)
      }}
    >
      Guardar en Mis muebles
    </Button>
  )
}
