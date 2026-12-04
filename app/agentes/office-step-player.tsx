// Step Player adapted from Rare UI, copyright (c) 2026 Swami Malode.
// https://github.com/swamimalode07/rare-ui/blob/93fd24e62ac8/components/ui/step-player.tsx
import { ArrowLeft, ArrowRight } from "lucide-react";
import { motion, useTransform, type MotionValue } from "motion/react";
import type { Office } from "@/lib/github-office";
import { stepDuration } from "./office-playback";

export function OfficeStepPlayer({ steps, step, playing, time, actor, seek, compact, illustrative }: {
  steps: NonNullable<Office["steps"]>; step: number; playing: boolean;
  time: MotionValue<number>; actor?: string; seek: (step: number) => void; compact?: boolean; illustrative?: boolean;
}) {
  const progress = useTransform(time, time => Math.min(1, Math.max(0, (time - step * stepDuration) / stepDuration)));
  const task = steps[step];
  return <section className="office-demo" aria-labelledby="office-demo-label">
    <div className="office-demo-head">
      <div><h4 id="office-demo-label">{illustrative ? "Demonstração ilustrativa" : "Demonstração"}</h4>
        <p className="office-demo-caption" aria-live={playing ? "off" : "polite"}>
          Etapa {step + 1} de {steps.length}{!compact && actor && <> · {actor}</>}
        </p>
      </div>
      <div className="office-step-transport" role="group" aria-label="Reprodução da demonstração">
        <button type="button" aria-label="Etapa anterior" disabled={steps.length < 2}
          onClick={() => seek((step - 1 + steps.length) % steps.length)}><ArrowLeft size={17} /></button>
        <button type="button" aria-label="Próxima etapa" disabled={steps.length < 2}
          onClick={() => seek((step + 1) % steps.length)}><ArrowRight size={17} /></button>
      </div>
    </div>
    {!compact && steps.length <= 5 ? <div className="office-step-track" role="group" aria-label="Etapas da demonstração">
      {steps.map((_, index) => <button type="button" key={index} aria-label={`Etapa ${index + 1}`}
        aria-current={step === index ? "step" : undefined} data-past={index < step || undefined} onClick={() => seek(index)}>
        <span aria-hidden="true">{step === index && <motion.i style={{ scaleX: progress }} />}</span>
      </button>)}
    </div> : <div className="office-step-progress" aria-hidden="true"><motion.i style={{ scaleX: progress }} /></div>}
    <div className="office-task-footer">
      <details className="office-task">
        <summary>Ver tarefa</summary>
        {compact && actor && <p>{actor}</p>}
        <p>{task.description}</p>
        <h5>Resultado esperado</h5>
        <p>{task.output}</p>
      </details>
      <a className="office-demo-credit" href="https://rareui.com" target="_blank" rel="noreferrer">Controle adaptado da Rare UI</a>
    </div>
  </section>;
}
