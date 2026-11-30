import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ReactNode } from "react";

export function QuoteDetailTabs({
  value,
  onValueChange,
  overview,
  quote,
  work,
  finance,
}: {
  value: string;
  onValueChange: (value: string) => void;
  overview: ReactNode;
  quote: ReactNode;
  work: ReactNode;
  finance: ReactNode;
}) {
  return (
    <Tabs value={value} onValueChange={onValueChange} className="screen-only">
      <div className="overflow-hidden rounded-[14px]">
        <TabsList className="flex h-auto w-full justify-start overflow-x-auto rounded-none rounded-t-[14px] border border-b-0 bg-card p-0 text-muted-foreground">
          <WorkspaceTab value="overview">Aperçu</WorkspaceTab>
          <WorkspaceTab value="quote">Devis</WorkspaceTab>
          <WorkspaceTab value="work">Suivi</WorkspaceTab>
          <WorkspaceTab value="finance">Finance</WorkspaceTab>
        </TabsList>
        <div className="rounded-b-[14px] border bg-muted/35 p-3 sm:p-4">
          <TabsContent value="overview" className="m-0">
            {overview}
          </TabsContent>
          <TabsContent value="quote" className="m-0">
            {quote}
          </TabsContent>
          <TabsContent value="work" className="m-0">
            {work}
          </TabsContent>
          <TabsContent value="finance" className="m-0">
            {finance}
          </TabsContent>
        </div>
      </div>
    </Tabs>
  );
}

function WorkspaceTab({ value, children }: { value: string; children: ReactNode }) {
  return (
    <TabsTrigger
      value={value}
      className="rounded-none border-b-[3px] border-transparent bg-transparent px-4 py-3 text-sm font-extrabold shadow-none data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
    >
      {children}
    </TabsTrigger>
  );
}
