"use client";

import { Dialog } from "radix-ui";

import { AiKeyBox } from "@/components/ai-key-box";
import { toast } from "@/components/toast";

/** Asks for the AI key where it's first needed, so no one has to go looking in Settings. */
export function AiKeyDialog({ onClose, onConnected }: { onClose: () => void; onConnected: () => void }) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-32px)] w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-dialog border border-line-popover bg-card p-6 shadow-menu">
          <Dialog.Title className="font-serif text-[22px] leading-tight">Add your AI key</Dialog.Title>
          <Dialog.Description className="sr-only">hunt uses your own AI account to write tailored documents.</Dialog.Description>
          <AiKeyBox
            onConnected={() => {
              toast("Your AI is connected. Go ahead.");
              onConnected();
              onClose();
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
