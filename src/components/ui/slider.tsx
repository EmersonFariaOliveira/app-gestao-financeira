"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";

import { cn } from "@/lib/utils";

export type SliderProps = {
  rotulo: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onValueChange: (v: number) => void;
  className?: string;
  disabled?: boolean;
};

/** Slider controlado com rótulo acessível (aria-label no polegar). */
export function Slider({
  rotulo,
  min,
  max,
  step = 1,
  value,
  onValueChange,
  className,
  disabled,
}: SliderProps) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onValueChange={(v) => onValueChange(Array.isArray(v) ? v[0] : (v as number))}
      className={cn("w-full", className)}
    >
      <SliderPrimitive.Control className="flex h-6 w-full touch-none items-center select-none">
        <SliderPrimitive.Track className="h-1.5 w-full rounded-full bg-muted">
          <SliderPrimitive.Indicator className="rounded-full bg-primary" />
          <SliderPrimitive.Thumb
            aria-label={rotulo}
            className="size-4 rounded-full border border-primary bg-background outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-[disabled]:opacity-50"
          />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}
