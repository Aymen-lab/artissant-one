import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { DOC_ASSETS_BUCKET } from "./doc-settings";

/** Signed URL (1 h) of a private logo or stamp in the company-assets bucket. */
export function useDocAssetUrl(path: string | null | undefined) {
  const { data } = useQuery({
    queryKey: ["doc-asset", path],
    enabled: !!path,
    staleTime: 50 * 60 * 1000,
    gcTime: 55 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from(DOC_ASSETS_BUCKET)
        .createSignedUrl(path!, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  return path ? data : undefined;
}
