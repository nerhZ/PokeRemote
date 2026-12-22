<script lang="ts">
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { onMount } from "svelte";

  onMount(() => {
    const src = page.url.searchParams;
    const params = new URLSearchParams();
    params.set("tab", "calc");
    const att = src.get("att") ?? src.get("a");
    const def = src.get("def") ?? src.get("b");
    if (att) params.set("a", att);
    if (def) params.set("b", def);
    for (const [k, v] of src) {
      if (k !== "att" && k !== "def" && k !== "a" && k !== "b" && k !== "tab") {
        params.set(k, v);
      }
    }
    goto(`${resolve("/matchup")}?${params.toString()}`, { replace: true });
  });
</script>

<svelte:head>
  <title>Redirecting - PokéRemote</title>
</svelte:head>
