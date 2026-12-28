<script lang="ts">
  let { size = 38 }: { size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
  <circle
    cx="32"
    cy="32"
    r="21"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-dasharray="28 5"
    transform="rotate(4 32 32)"
  />
  <path d="M32 0l5.8 25.9L59 32l-21.2 6.1L32 64l-5.8-25.9L5 32l21.2-6.1L32 0Z" fill="currentColor" />
  <path d="M32 22l3.6 10L32 42l-3.6-10z" fill="#223c41" />
  <g stroke="currentColor" stroke-width="1.7">
    <path d="M14 14l9 9m18 18 9 9M14 50l9-9m18-18 9-9" />
  </g>
</svg>
