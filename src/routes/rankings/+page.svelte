<script lang="ts">
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { onMount } from "svelte";

  onMount(() => {
    goto(`${resolve("/")}?view=table&sort=bst-desc`, { replace: true });
  });
</script>
