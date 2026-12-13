import { ArrowSquareOut, Check, Copy } from '@phosphor-icons/react'
import { useState } from 'react'
import { shellmBaseUrl, SHELLM_ERROR } from '../../ports/providerHosts'
import { Field, Input } from './Field'

export function SheLLM({ host, onHost, origin, learnUrl }: { host: string; onHost: (h: string) => void; origin: string; learnUrl: string }) {
  const [copied, setCopied] = useState(false)
  const line = `SHELLM_CORS_ORIGINS=${origin}`
  const copy = async () => {
    await navigator.clipboard.writeText(line)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        <span className="font-medium">SheLLM</span> usa Claude Code o Codex. Tu instancia recibe las consultas, las fotos que adjuntes y la llave si la ingresas.{' '}
        <a href={learnUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium underline underline-offset-2">
          Conoce SheLLM <ArrowSquareOut />
        </a>
      </p>
      <Field label="Dirección" help="Usa la URL de la API de tu instancia, con o sin /v1." error={!shellmBaseUrl(host) && SHELLM_ERROR}>
        <Input autoCapitalize="none" spellCheck={false} inputMode="url" value={host} onChange={(e) => onHost(e.target.value)} placeholder="http://127.0.0.1:6100" className="numerals" />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span>Para que esta página pueda hablarle, agrega su origen a la configuración de SheLLM:</span>
        <span className="flex items-center gap-2 border-2 border-graphite bg-kraft px-3 py-2">
          <code className="numerals flex-1 truncate text-xs">{line}</code>
          <button type="button" onClick={() => void copy()} aria-label="Copiar" className="text-graphite-2 hover:text-graphite">
            {copied ? <Check /> : <Copy />}
          </button>
        </span>
      </div>
    </div>
  )
}
