// ボタンを押すと開く、操作の一覧（スマホの画面のヘッダで使う）。
// HTML の popover で開閉する（外を押すか Esc で閉じる）。

import { useId, useRef, type ComponentType } from "react";

export type MenuItem = { label: string; icon: ComponentType; onSelect: () => void; disabled?: boolean; title?: string };

type Props = {
  label: string;
  icon: ComponentType;
  items: MenuItem[];
  // ボタンに名前も出すか（出さなければアイコンだけ）
  showLabel?: boolean;
};

export function Menu({ label, icon: ButtonIcon, items, showLabel = false }: Props) {
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  return (
    <>
      <button
        type="button"
        className={showLabel ? undefined : "lc-icon-button"}
        popoverTarget={id}
        aria-label={showLabel ? undefined : label}
        title={label}
      >
        <ButtonIcon />
        {showLabel && label}
      </button>
      <div ref={popover} id={id} popover="auto" className="lc-menu" aria-label={label}>
        {items.map(({ label: itemLabel, icon: ItemIcon, onSelect, disabled, title }) => (
          <button
            key={itemLabel}
            type="button"
            disabled={disabled}
            title={title}
            onClick={() => {
              popover.current?.hidePopover();
              onSelect();
            }}
          >
            <ItemIcon />
            {itemLabel}
          </button>
        ))}
      </div>
    </>
  );
}
