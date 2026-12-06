
<script lang="ts">
  import NovaSourcesPanel from './NovaSourcesPanel.svelte';
</script>

<section class="projects-page">
  <div class="page-intro">
    <span class="eyebrow">ÉCOSYSTÈME NOVA</span>
    <h1>Projets NOVA</h1>
    <p>
      Retrouvez les projets associés à NOVA et leurs dernières publications.
    </p>
  </div>

  <NovaSourcesPanel />
</section>

<style>
  .projects-page {
    padding-bottom: 24px;
  }

  .page-intro {
    padding: 45px 0 10px;
  }

  .page-intro p {
    margin-top: 12px;
    color: var(--muted);
    font-size: .9rem;
  }
</style>
