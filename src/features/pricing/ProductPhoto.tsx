// Foto do produto em Preços e custos (passo 2.6, D-42): a miniatura de 64 px é o próprio botão
// "Escolher foto" (galeria ou câmera do Android). Salva sozinha, sem tela de confirmação; "Tirar
// foto" volta a vaquinha. Só o dono vê (a tela some no modo Banca).
import { useRef, useState } from 'react';
import type { ProductPhotoResult } from '@/application/catalog/productPhoto';
import iconePiscando from '@/assets/brand/icone-piscando.webp';
import { photoResultText } from './pricingText';

export interface ProductPhotoActions {
  readonly setProductPhoto: (productId: string, source: Blob) => Promise<ProductPhotoResult>;
  readonly removeProductPhoto: (productId: string) => Promise<ProductPhotoResult>;
}

export interface ProductPhotoProps extends ProductPhotoActions {
  readonly productId: string;
  readonly productName: string;
  readonly photo: string | null;
  readonly onSaved: () => Promise<void>;
}

export function ProductPhoto(props: ProductPhotoProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ReturnType<typeof photoResultText> | null>(null);

  async function run(action: () => Promise<ProductPhotoResult>, removed: boolean): Promise<void> {
    setBusy(true);
    setStatus(null);
    try {
      const result = await action();
      setStatus(photoResultText(result, removed));
      if (result.ok) await props.onSaved();
    } catch {
      setStatus(photoResultText({ ok: false, error: 'not_an_image' }, removed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          aria-label={`${props.photo === null ? 'Escolher foto' : 'Trocar foto'} de ${props.productName}`}
          className="toque pressiona foco-chunky border-chunky rounded-chunky-sm shadow-chunky-sm size-16 shrink-0 overflow-hidden bg-rosa-claro"
        >
          <img
            src={props.photo ?? iconePiscando}
            alt=""
            width={400}
            height={400}
            draggable={false}
            className={[
              'pointer-events-none size-full object-cover',
              props.photo === null ? 'p-1.5 object-contain' : '',
              busy ? 'opacity-50' : '',
            ].join(' ')}
          />
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="font-display truncate text-lg font-semibold">{props.productName}</h2>
          <span className="text-texto-suave text-sm font-bold">
            {busy
              ? 'Salvando foto…'
              : props.photo === null
                ? 'Toque para pôr foto'
                : 'Toque para trocar'}
          </span>
        </div>
        {props.photo !== null && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => props.removeProductPhoto(props.productId), true)}
            className="toque pressiona foco-chunky border-chunky rounded-chunky-sm min-h-toque shrink-0 bg-papel px-3 font-display text-base font-semibold text-tinta"
          >
            Tirar foto
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file !== undefined)
            void run(() => props.setProductPhoto(props.productId, file), false);
        }}
      />
      {status !== null && (
        <p
          role="status"
          className={[
            'border-chunky rounded-chunky-sm px-3 py-1 text-sm font-bold text-tinta',
            status.tone === 'ok' ? 'bg-ok' : 'bg-erro',
          ].join(' ')}
        >
          {status.text}
        </p>
      )}
    </div>
  );
}
