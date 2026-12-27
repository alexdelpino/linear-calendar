<script>
  import { iconSvg } from '../lib/icons.js';
  let { name = 'star', cls = 'ic' } = $props();
</script>
{@html iconSvg(name, cls)}
