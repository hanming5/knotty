import * as Dialog from '@radix-ui/react-dialog'
import { FolderOpen } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { DESIGN_FILE_EXTENSION, type DesignFileRejection } from '../../domain/session/file'
import { currentDesign, type DesignState } from '../../domain/session/state'
import { useServices } from '../services'
import { keepLabel, lossNote, lossOf, type SwapLoss } from '../spotlight/swap'
import { useStore } from '../store'
import { Button } from '../system/components'
import { SaveFirst } from '../library/SaveFirst'
import { DownloadFirst } from './DownloadFirst'

const REJECTION: Record<DesignFileRejection, string> = {
  'not-knotty': 'Ese archivo no es un diseño de Knotty.',
  newer: 'Ese diseño se guardó con un Knotty más nuevo. Actualiza Knotty y vuelve a abrirlo.',
  invalid: 'El archivo está dañado y no se pudo abrir.',
  'too-large': 'El archivo es demasiado grande para ser un diseño de Knotty.',
}

/** Opens a `.knotty` file in the Studio; it asks first when the open design would be lost. */
export function OpenDesignFile({ className = '' }: { className?: string }) {
  const { files } = useServices()
  const openDesign = useStore((s) => s.openDesign)
  const input = useRef<HTMLInputElement>(null)
  const [asking, setAsking] = useState<{ state: DesignState; loss: SwapLoss } | null>(null)
  const [rejection, setRejection] = useState<DesignFileRejection | null>(null)
  const current = useStore((s) => s.state)
  const openName = current ? currentDesign(current).name : null

  const read = async (file: File) => {
    setRejection(null)
    const result = await files.decode(file)
    if (!result.ok) return setRejection(result.reason)
    const loss = lossOf(useStore.getState())
    if (loss) setAsking({ state: result.state, loss })
    else openDesign(result.state)
  }
  const open = () => asking && openDesign(asking.state)

  return (
    <>
      <Button variant="ghost" className={`gap-2 ${className}`} onClick={() => input.current?.click()}>
        <FolderOpen aria-hidden /> Abrir un archivo
      </Button>
      <input
        ref={input}
        type="file"
        accept={`${DESIGN_FILE_EXTENSION},application/json`}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void read(file)
        }}
      />
      {rejection && (
        <p role="alert" className="basis-full border-l-8 border-graphite pl-3 text-sm font-medium text-graphite">
          {REJECTION[rejection]}
        </p>
      )}
      <Dialog.Root open={!!asking} onOpenChange={(show) => !show && setAsking(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="scrim fixed inset-0 z-40 bg-graphite/50" />
          <Dialog.Content className="sheet fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md flex-col gap-4 border-2 border-graphite bg-bone sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2">
            <Dialog.Title className="ink-band px-5 py-3 font-display text-2xl leading-tight font-semibold uppercase">¿Abrir {asking ? currentDesign(asking.state).name : 'el archivo'}?</Dialog.Title>
            <Dialog.Description className="px-5 text-base text-graphite">{asking && lossNote(asking.loss, openName)}</Dialog.Description>
            <div className="flex flex-wrap justify-end gap-2 border-t-2 border-graphite px-5 py-3">
              <Dialog.Close asChild>
                <Button variant="secondary">{asking && keepLabel(asking.loss, openName)}</Button>
              </Dialog.Close>
              {asking?.loss === 'design' && <SaveFirst onLeave={() => setAsking(null)} />}
              {asking?.loss === 'design' && <DownloadFirst />}
              <Button variant="danger" onClick={open}>
                {asking ? `Abrir ${currentDesign(asking.state).name}` : 'Abrir'}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
