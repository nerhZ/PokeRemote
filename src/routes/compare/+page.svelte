<script lang="ts">
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { onMount } from "svelte";

  onMount(() => {
    const params = new URLSearchParams(page.url.search);
    params.set("tab", "compare");
    goto(`${resolve("/matchup")}?${params.toString()}`, { replace: true });
  });
</script>

<svelte:head>
  <title>Redirecting - PokéRemote</title>
</svelte:head>
