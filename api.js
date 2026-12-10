// api.js — todo acesso a dados passa por aqui (Supabase)
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

let sb = null;
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const chk = ({ data, error }) => { if (error) throw error; return data; };

const SEL_AG = `*, cliente:clientes(id,nome,telefone,email,data_nascimento,aniversario_dia,aniversario_mes,cep,logradouro,numero,complemento,bairro,cidade,uf,referencia,lat,lng),
  itens:agendamento_itens(*), equipe:agendamento_equipe(*)`;

async function todos(qFactory, passo = 1000) {
  let out = [], de = 0;
  for (;;) {
    const lote = chk(await qFactory().range(de, de + passo - 1));
    out = out.concat(lote);
    if (lote.length < passo) break;
    de += passo;
  }
  return out;
}

export const api = {
  configurado: () => !SUPABASE_URL.includes('__'),

  init() {
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'brupolak-auth' },
    });
  },

  // ---------- Autenticação ----------
  async sessao() { return chk(await sb.auth.getSession()).session; },
  aoMudarSessao(cb) { sb.auth.onAuthStateChange((ev, s) => cb(ev, s)); },
  async entrar(email, senha) { return chk(await sb.auth.signInWithPassword({ email, password: senha })); },
  async primeiroAcesso(email, codigo, senha) {
    const r = chk(await sb.auth.signUp({
      email, password: senha,
      options: { data: { codigo_convite: codigo }, emailRedirectTo: location.origin + location.pathname },
    }));
    // Com a confirmação por e-mail ligada no Supabase, não há sessão até a pessoa clicar no link
    return { ...r, pendenteConfirmacao: !r.session };
  },
  async sair() { await sb.auth.signOut(); },
  async alterarSenha(nova) { return chk(await sb.auth.updateUser({ password: nova })); },
  async meuPerfil() { return chk(await sb.rpc('meu_perfil')); },
  /** 'ativo' | 'inativo' | 'sem_cadastro' — para a mensagem certa quando o login não tem acesso */
  async situacaoAcesso() { return chk(await sb.rpc('situacao_acesso')); },

  // ---------- Configurações ----------
  async config() { return chk(await sb.from('configuracoes').select('*').eq('id', 1).maybeSingle()); },
  async salvarConfig(c) { const { id, updated_at, ...d } = c; return chk(await sb.from('configuracoes').update(d).eq('id', 1).select().single()); },

  // ---------- Profissionais ----------
  async profissionais() {
    return chk(await sb.from('profissionais')
      .select('id,nome,email,telefone,especialidades,papel,taxa_percentual,cor,chave_pix,observacoes,ativo,user_id,convite_expira_em,created_at')
      .order('papel').order('nome'));
  },
  async salvarProfissional(p) {
    const { id, user_id, convite_expira_em, created_at, ...d } = p;
    if (d.email === '') d.email = null;
    if (id) return chk(await sb.from('profissionais').update(d).eq('id', id).select().single());
    return chk(await sb.from('profissionais').insert(d).select().single());
  },
  async excluirProfissional(id) { return chk(await sb.from('profissionais').delete().eq('id', id)); },
  async gerarConvite(id) { return chk(await sb.rpc('gerar_convite', { p_profissional_id: id })); },
  async resetarAcesso(id) { return chk(await sb.rpc('resetar_acesso', { p_profissional_id: id })); },

  // ---------- Clientes ----------
  async clientes() { return todos(() => sb.from('clientes').select('*').order('nome')); },
  async cliente(id) { return chk(await sb.from('clientes').select('*').eq('id', id).single()); },
  async salvarCliente(c) {
    const { id, created_at, updated_at, ...d } = c;
    for (const k of Object.keys(d)) if (d[k] === '') d[k] = null;
    if (id) return chk(await sb.from('clientes').update(d).eq('id', id).select().single());
    return chk(await sb.from('clientes').insert(d).select().single());
  },
  async excluirCliente(id) { return chk(await sb.from('clientes').delete().eq('id', id)); },
  async historicoCliente(id) {
    return chk(await sb.from('agendamentos').select(SEL_AG).eq('cliente_id', id).order('inicio', { ascending: false }));
  },

  // ---------- Serviços ----------
  async servicos() { return chk(await sb.from('servicos').select('*').order('ordem').order('nome')); },
  async salvarServico(s) {
    const { id, created_at, updated_at, ...d } = s;
    if (id) return chk(await sb.from('servicos').update(d).eq('id', id).select().single());
    return chk(await sb.from('servicos').insert(d).select().single());
  },
  async excluirServico(id) { return chk(await sb.from('servicos').delete().eq('id', id)); },

  // ---------- Produtos e custo por serviço (admin) ----------
  async produtos() { return chk(await sb.from('produtos').select('*').order('nome')); },
  async salvarProduto(p) {
    const { id, created_at, updated_at, ...d } = p;
    if (id) return chk(await sb.from('produtos').update(d).eq('id', id).select().single());
    return chk(await sb.from('produtos').insert(d).select().single());
  },
  async excluirProduto(id) { return chk(await sb.from('produtos').delete().eq('id', id)); },
  async fichas() { return chk(await sb.from('servico_produtos').select('*')); },
  async salvarFicha(servicoId, linhas, custoExtra) {
    if (linhas.length) {
      chk(await sb.from('servico_produtos').upsert(
        linhas.map((l) => ({ servico_id: servicoId, produto_id: l.produto_id, quantidade: l.quantidade })),
        { onConflict: 'servico_id,produto_id' }));
    }
    let del = sb.from('servico_produtos').delete().eq('servico_id', servicoId);
    if (linhas.length) del = del.not('produto_id', 'in', `(${linhas.map((l) => l.produto_id).join(',')})`);
    chk(await del);
    chk(await sb.from('servicos').update({ custo_extra: custoExtra }).eq('id', servicoId));
  },
  /** Faz os atendimentos já registrados deste serviço usarem o custo atual da ficha */
  async limparCustosRegistrados(servicoId) {
    chk(await sb.from('agendamento_itens').update({ custo_unitario: null }).eq('servico_id', servicoId).not('custo_unitario', 'is', null));
  },

  // ---------- Despesas: gastos do mês e compras de equipamento (admin) ----------
  async despesas() { return chk(await sb.from('despesas').select('*').order('data', { ascending: false })); },
  async salvarDespesa(d) {
    const { id, created_at, updated_at, ...x } = d;
    if (id) return chk(await sb.from('despesas').update(x).eq('id', id).select().single());
    return chk(await sb.from('despesas').insert(x).select().single());
  },
  async excluirDespesa(id) { return chk(await sb.from('despesas').delete().eq('id', id)); },

  // ---------- Agendamentos (admin) ----------
  async agendamentos(inicio, fim) {
    return todos(() => sb.from('agendamentos').select(SEL_AG)
      .lt('inicio', new Date(fim).toISOString()).gt('fim', new Date(inicio).toISOString())
      .order('inicio'));
  },
  async orcamentos() {
    return chk(await sb.from('agendamentos').select(SEL_AG).eq('status', 'orcamento').order('inicio'));
  },
  async agendamento(id) { return chk(await sb.from('agendamentos').select(SEL_AG).eq('id', id).single()); },
  async salvarAgendamento(payload) { return chk(await sb.rpc('salvar_agendamento', { p: payload })); },
  async excluirAgendamento(id) {
    // comprovantes de repasse deste atendimento: apagados do armazenamento depois da exclusão (antes ficavam perdidos)
    const comps = (chk(await sb.from('agendamento_equipe').select('comprovante_path').eq('agendamento_id', id)) || [])
      .map((x) => x.comprovante_path).filter(Boolean);
    chk(await sb.from('agendamentos').delete().eq('id', id));
    if (comps.length) await sb.storage.from('comprovantes').remove(comps).catch(() => {});
  },
  async mudarStatus(id, status) { return chk(await sb.from('agendamentos').update({ status }).eq('id', id)); },
  /** pago=false limpa data e comprovante. comprovante: undefined = não mexe; null = remove; texto = caminho */
  async marcarRepasse(agendamentoId, profissionalId, pago, { data, comprovante } = {}) {
    const d = { repasse_pago: pago, repasse_pago_em: pago ? (data || hojeISO()) : null };
    if (!pago) d.comprovante_path = null;
    else if (comprovante !== undefined) d.comprovante_path = comprovante;
    return chk(await sb.from('agendamento_equipe').update(d)
      .eq('agendamento_id', agendamentoId).eq('profissional_id', profissionalId));
  },

  // ---------- Comprovantes (Storage privado) ----------
  async enviarComprovante(profissionalId, blob) {
    const nome = `${hojeISO()}-${crypto.randomUUID().slice(0, 8)}.jpg`;
    const path = `${profissionalId}/${nome}`;
    chk(await sb.storage.from('comprovantes').upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
    return path;
  },
  async urlComprovante(path) {
    return chk(await sb.storage.from('comprovantes').createSignedUrl(path, 600)).signedUrl;
  },
  async removerComprovante(path) {
    const { count } = await sb.from('agendamento_equipe').select('agendamento_id', { count: 'exact', head: true }).eq('comprovante_path', path);
    if (!count) chk(await sb.storage.from('comprovantes').remove([path]));
  },

  // ---------- Parceira ----------
  async minhaAgenda(inicio, fim) {
    return chk(await sb.rpc('minha_agenda', { p_inicio: new Date(inicio).toISOString(), p_fim: new Date(fim).toISOString() })) || [];
  },

  // ---------- Clientes sem atendimento recente / mensagens ----------
  /** Histórico enxuto de todos os atendimentos (para calcular o último de cada cliente) */
  async historicoAtendimentos() {
    return todos(() => sb.from('agendamentos')
      .select('id,cliente_id,inicio,status,lat,lng,itens:agendamento_itens(servico_id,descricao,quantidade,valor_unitario),valor_deslocamento,desconto')
      .neq('status', 'orcamento').neq('status', 'cancelado').order('inicio'));
  },
  async modelosMensagem() { return chk(await sb.from('mensagens_modelos').select('*').order('ordem').order('nome')); },
  async salvarModelo(m) {
    const { id, created_at, updated_at, ...d } = m;
    if (id) return chk(await sb.from('mensagens_modelos').update(d).eq('id', id).select().single());
    return chk(await sb.from('mensagens_modelos').insert(d).select().single());
  },
  async excluirModelo(id) { return chk(await sb.from('mensagens_modelos').delete().eq('id', id)); },
  async registrarEnvio(clienteId, modeloNome, texto) {
    return chk(await sb.from('mensagens_enviadas').insert({ cliente_id: clienteId, modelo_nome: modeloNome || null, texto }));
  },
  /** Último envio por cliente */
  async ultimosEnvios() {
    const l = await todos(() => sb.from('mensagens_enviadas').select('cliente_id,modelo_nome,enviado_em').order('enviado_em', { ascending: false }));
    const m = new Map();
    for (const e of l) if (!m.has(e.cliente_id)) m.set(e.cliente_id, e);
    return m;
  },

  // ---------- Backup ----------
  async exportarTudo() {
    const tabelas = ['configuracoes', 'profissionais', 'clientes', 'servicos', 'agendamentos', 'agendamento_itens', 'agendamento_equipe', 'mensagens_modelos', 'mensagens_enviadas', 'produtos', 'servico_produtos', 'despesas'];
    const out = { exportado_em: new Date().toISOString() };
    for (const t of tabelas) {
      out[t] = await todos(() => {
        const q = sb.from(t).select(t === 'profissionais'
          ? 'id,nome,email,telefone,especialidades,papel,taxa_percentual,cor,chave_pix,observacoes,ativo,created_at'
          : '*');
        return q.order({ agendamento_equipe: 'agendamento_id', servico_produtos: 'servico_id' }[t] || 'id');
      });
    }
    return out;
  },
};
