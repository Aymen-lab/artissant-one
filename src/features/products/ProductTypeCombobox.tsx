import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { PRODUCT_TYPE_SUGGESTIONS } from "./products.types";

export function ProductTypeCombobox({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const filtered = useMemo(() => {
    const needle = value.trim().toLocaleLowerCase("fr-FR");
    if (!needle) return PRODUCT_TYPE_SUGGESTIONS;
    return PRODUCT_TYPE_SUGGESTIONS.filter((suggestion) =>
      suggestion.toLocaleLowerCase("fr-FR").includes(needle),
    );
  }, [value]);
  const custom = value.trim() && !PRODUCT_TYPE_SUGGESTIONS.some((item) => item === value.trim());

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="flex gap-2">
        <Input
          value={value}
          disabled={disabled}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Ex: Fenêtre, Pergola aluminium..."
        />
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={disabled}
            aria-label="Choisir un type de produit"
          >
            <ChevronDown className="size-4" />
          </Button>
        </PopoverTrigger>
      </div>
      <PopoverContent className="w-80 p-1" align="start">
        <div className="max-h-64 overflow-auto">
          {filtered.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => {
                onChange(suggestion);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-md px-3 py-2 text-start text-sm hover:bg-muted"
            >
              {suggestion}
              <Check className={cn("size-4 opacity-0", value === suggestion && "opacity-100")} />
            </button>
          ))}
          {custom && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-full rounded-md px-3 py-2 text-start text-sm text-primary hover:bg-muted"
            >
              Utiliser "{value.trim()}"
            </button>
          )}
          {!filtered.length && !custom && (
            <div className="px-3 py-2 text-sm text-muted-foreground">Aucune suggestion.</div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
