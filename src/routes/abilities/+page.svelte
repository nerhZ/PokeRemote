<script lang="ts">
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { onMount } from "svelte";

  onMount(() => {
    const q = page.url.searchParams.get("q");
    const params = new URLSearchParams({ tab: "abilities" });
    if (q) params.set("q", q);
    goto(`${resolve("/reference")}?${params.toString()}`, { replace: true });
  });
</script>

<svelte:head>
  <title>Redirecting - PokéRemote</title>
</svelte:head>
