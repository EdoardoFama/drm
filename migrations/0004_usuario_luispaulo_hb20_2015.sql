-- 0004_usuario_luispaulo_hb20_2015.sql: Veículo Hyundai HB20 2015 de Luis Paulo e catálogo dedicado de peças HB20

-- 1. Garantir todas as categorias padrão
INSERT OR IGNORE INTO categoria_peca (nome) VALUES
  ('Motor'),
  ('Ignição'),
  ('Alimentação'),
  ('Arrefecimento'),
  ('Transmissão'),
  ('Suspensão'),
  ('Direção'),
  ('Freios'),
  ('Elétrica'),
  ('Escapamento'),
  ('Carroceria/Acabamento'),
  ('Filtros e Fluidos'),
  ('Pneus e Rodas');

-- 2. Veículo inicial do usuário luispaulo (Luis Paulo) — Hyundai HB20 2015
INSERT INTO carro (modelo, ano, motor, versao, placa, km_atual, cor, observacoes, usuario, tipo_veiculo)
SELECT
  'Hyundai HB20',
  2015,
  '1.0 12V Kappa / 1.6 16V Gamma Flex',
  '',
  '',
  0,
  '',
  'Hyundai HB20 2015 — Carro de Luis Paulo',
  'luispaulo',
  'HB20'
WHERE NOT EXISTS (
  SELECT 1 FROM carro WHERE LOWER(usuario) = 'luispaulo'
);

-- 3. Catálogo de Peças dedicado — Hyundai HB20 2015 (1ª geração: 1.0 12V Kappa e 1.6 16V Gamma Flex)
-- Filtros e Fluidos
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Óleo do motor 5W-30 100% Sintético (API SN/SP, ILSAC GF-5/GF-6)',
       (SELECT id FROM categoria_peca WHERE nome='Filtros e Fluidos'),
       '5W30 API SP / ILSAC GF-6',
       'Shell Helix / Mobil / Total',
       10000,
       12,
       'Capacidade com filtro: ~2,9 L (1.0 Kappa) ou ~3,3 L (1.6 Gamma). Em uso severo (trânsito intenso/trajetos curtos), antecipar para 5.000 km ou 6 meses.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Óleo do motor 5W-30 100% Sintético (API SN/SP, ILSAC GF-5/GF-6)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Filtro de óleo do motor',
       (SELECT id FROM categoria_peca WHERE nome='Filtros e Fluidos'),
       '26300-02503 (1.0) / 26300-35503 (1.6)',
       'Hyundai Mobis / Mann-Filter',
       10000,
       12,
       'Motor 1.0 Kappa: Mann W7023 ou W6300 / Mahle OC1225. Motor 1.6 Gamma: Mann W811/80. Trocar sempre junto com o óleo do motor.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Filtro de óleo do motor' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Filtro de ar do motor',
       (SELECT id FROM categoria_peca WHERE nome='Filtros e Fluidos'),
       '28113-04000 (1.0) / 28113-1S100 (1.6)',
       'Hyundai Mobis / Mann-Filter',
       15000,
       12,
       'Motor 1.0 12V: Mann C22015 / Tecfil ARL2338 / Mahle LX3800. Motor 1.6 16V: 28113-1S100. Antecipar em estradas de terra ou muita poeira.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Filtro de ar do motor' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Filtro de ar-condicionado (cabine / antipólen)',
       (SELECT id FROM categoria_peca WHERE nome='Filtros e Fluidos'),
       '97133-1S000',
       'Hyundai Mobis / Mahle / Bosch',
       10000,
       12,
       'Compatível com toda a linha HB20 1ª geração (2012–2019). Equivalentes: Mahle LA301 / Wega AKX1966.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Filtro de ar-condicionado (cabine / antipólen)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Filtro de combustível (Flex)',
       (SELECT id FROM categoria_peca WHERE nome='Filtros e Fluidos'),
       '31911-2E000',
       'Hyundai Mobis / Tecfil / Mahle',
       10000,
       12,
       'Troca recomendada a cada 10.000 km ou 12 meses (especialmente ao abastecer com etanol).',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Filtro de combustível (Flex)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Fluido de freio DOT 4',
       (SELECT id FROM categoria_peca WHERE nome='Filtros e Fluidos'),
       'DOT 4 LV',
       'Bosch / Ate / Varga',
       40000,
       24,
       'Substituição completa com sangria nas 4 rodas (sistema com ABS e EBD de série no HB20 2015).',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Fluido de freio DOT 4' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Líquido de arrefecimento (Aditivo orgânico + água desmineralizada 50/50)',
       (SELECT id FROM categoria_peca WHERE nome='Filtros e Fluidos'),
       'Coolant Orgânico OAT 50/50',
       'Hyundai Mobis / Paraflu / Motul',
       60000,
       36,
       'Motores Kappa e Gamma em alumínio exigem aditivo orgânico diluído 50/50 com água desmineralizada; nunca usar água de torneira.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Líquido de arrefecimento (Aditivo orgânico + água desmineralizada 50/50)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Óleo do câmbio (Manual 75W-85 GL-4 / Automático ATF SP-III ou SP-IV)',
       (SELECT id FROM categoria_peca WHERE nome='Filtros e Fluidos'),
       '75W-85 GL-4 (MT) / ATF SP-III ou SP-IV (AT)',
       'Hyundai Mobis / Shell',
       60000,
       48,
       'HB20 2015 utiliza câmbio manual de 5 marchas ou automático de 4 marchas (1.6). Confirmar especificação do câmbio antes da troca.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Óleo do câmbio (Manual 75W-85 GL-4 / Automático ATF SP-III ou SP-IV)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Fluido da direção hidráulica (PSF-4 / ATF)',
       (SELECT id FROM categoria_peca WHERE nome='Filtros e Fluidos'),
       'PSF-4 / Dexron III',
       'Hyundai Mobis / Lubrax',
       60000,
       48,
       'Toda a linha HB20 2015 utiliza direção hidráulica; verificar nível periodicamente e renovar o fluido preventivamente.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Fluido da direção hidráulica (PSF-4 / ATF)' AND tipo_veiculo = 'HB20');

-- Motor
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Correia Poly-V (alternador, ar-condicionado e direção hidráulica)',
       (SELECT id FROM categoria_peca WHERE nome='Motor'),
       '6PK1255 (1.0) / 6PK2135 (1.6)',
       'Dayco / Gates / Continental',
       60000,
       48,
       'O HB20 2015 não usa correia dentada (possui corrente de comando). Esta correia aciona alternador, A/C e bomba hidráulica.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Correia Poly-V (alternador, ar-condicionado e direção hidráulica)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Tensor e polias da correia Poly-V',
       (SELECT id FROM categoria_peca WHERE nome='Motor'),
       '25281-2B000',
       'INA / SKF / Hyundai Mobis',
       60000,
       NULL,
       'Inspecionar folgas e ruídos de rolamento a cada substituição da correia Poly-V.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Tensor e polias da correia Poly-V' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Kit corrente de comando (corrente, tensor hidráulico e guias)',
       (SELECT id FROM categoria_peca WHERE nome='Motor'),
       '24321-04000 (1.0) / 24321-2B200 (1.6)',
       'Hyundai Mobis',
       150000,
       NULL,
       'Motores 1.0 Kappa e 1.6 Gamma usam corrente metálica de sincronismo (sem correia dentada). Inspecionar se houver ruído metálico na partida.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Kit corrente de comando (corrente, tensor hidráulico e guias)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Junta da tampa de válvulas',
       (SELECT id FROM categoria_peca WHERE nome='Motor'),
       '22441-04000 (1.0) / 22441-2B002 (1.6)',
       'Sabó / Elring / Hyundai Mobis',
       NULL,
       NULL,
       'Substituir em caso de ressecamento ou vazamento de óleo na parte superior do motor ou poços de vela.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Junta da tampa de válvulas' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Coxim do motor (direito, esquerdo ou inferior/torção)',
       (SELECT id FROM categoria_peca WHERE nome='Motor'),
       '21810-1S000',
       'Hyundai Mobis / Axios / Sampel',
       NULL,
       NULL,
       'Desgaste comum no HB20 2015; sintomas incluem vibração excessiva na cabine em marcha lenta ou trancos ao arrancar.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Coxim do motor (direito, esquerdo ou inferior/torção)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Retentor do virabrequim (dianteiro / traseiro)',
       (SELECT id FROM categoria_peca WHERE nome='Motor'),
       NULL,
       'Sabó / Corteco',
       NULL,
       NULL,
       'Substituir em caso de vazamento de óleo na polia do virabrequim ou entre motor e câmbio.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Retentor do virabrequim (dianteiro / traseiro)' AND tipo_veiculo = 'HB20');

-- Ignição
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Velas de ignição (jogo com 3 velas 1.0 / 4 velas 1.6)',
       (SELECT id FROM categoria_peca WHERE nome='Ignição'),
       'NGK LZKR6B-10E / LZKR7B-DE / SILZKR6B10E',
       'NGK / Hyundai Mobis',
       40000,
       36,
       'Motor 1.0 Kappa usa 3 velas; motor 1.6 Gamma usa 4 velas. Com velas Iridium, o intervalo pode chegar a 60.000–80.000 km.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Velas de ignição (jogo com 3 velas 1.0 / 4 velas 1.6)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Bobina de ignição individual (COP — tipo caneta)',
       (SELECT id FROM categoria_peca WHERE nome='Ignição'),
       '27301-04000 (1.0) / 27301-2B010 (1.6)',
       'Hyundai Mobis / Delphi / Gauss',
       NULL,
       NULL,
       'Sistema com bobina individual por cilindro (3 no 1.0 ou 4 no 1.6), sem cabos de vela nem distribuidor.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Bobina de ignição individual (COP — tipo caneta)' AND tipo_veiculo = 'HB20');

-- Alimentação
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Limpeza de bicos injetores e corpo de borboleta (TBI)',
       (SELECT id FROM categoria_peca WHERE nome='Alimentação'),
       'Serviço Injeção Eletrônica Flex',
       'Oficina Especializada',
       40000,
       36,
       'Mantém marcha lenta estável, partida a frio eficiente e consumo de combustível dentro do padrão.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Limpeza de bicos injetores e corpo de borboleta (TBI)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Bomba de combustível elétrica (módulo no tanque)',
       (SELECT id FROM categoria_peca WHERE nome='Alimentação'),
       '31110-1S000',
       'Bosch / Delphi / Hyundai Mobis',
       NULL,
       NULL,
       'Localizada dentro do tanque de 50 L; verificar também o pré-filtro pescador em caso de perda de pressão.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Bomba de combustível elétrica (módulo no tanque)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Sonda lambda (sensor de oxigênio pré / pós-catalisador)',
       (SELECT id FROM categoria_peca WHERE nome='Alimentação'),
       '39210-04000 / 39210-2B210',
       'NTK / Bosch / Hyundai Mobis',
       NULL,
       NULL,
       'Substituir em caso de luz de injeção acesa (diagnóstico OBD2), falhas na mistura ou consumo elevado.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Sonda lambda (sensor de oxigênio pré / pós-catalisador)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Tanquinho / bomba de partida a frio (sistema Flex)',
       (SELECT id FROM categoria_peca WHERE nome='Alimentação'),
       NULL,
       'Hyundai Mobis / Marilia',
       NULL,
       NULL,
       'Manter abastecido com gasolina aditivada/premium ao rodar com etanol em dias frios; verificar bombinha e solenoide se falhar na partida.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Tanquinho / bomba de partida a frio (sistema Flex)' AND tipo_veiculo = 'HB20');

-- Arrefecimento
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Válvula termostática (e flange/carcaça)',
       (SELECT id FROM categoria_peca WHERE nome='Arrefecimento'),
       '25500-2B000',
       'Hyundai Mobis / MTE-Thomson / Wahler',
       80000,
       NULL,
       'Troca preventiva recomendada perto de 80.000–100.000 km; motores em alumínio não toleram superaquecimento.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Válvula termostática (e flange/carcaça)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Bomba d''água',
       (SELECT id FROM categoria_peca WHERE nome='Arrefecimento'),
       '25100-04000 (1.0) / 25100-2B700 (1.6)',
       'Hyundai Mobis / Urba / Schadek',
       100000,
       NULL,
       'Inspecionar folga no eixo e vazamentos a cada revisão; troca preventiva recomendada aos 100.000 km.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Bomba d''água' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Radiador e eletroventilador (ventoinha)',
       (SELECT id FROM categoria_peca WHERE nome='Arrefecimento'),
       '25310-1S000',
       'Valeo / Visconde / Hyundai Mobis',
       NULL,
       NULL,
       'Verificar estanqueidade, obstrução nas aletas e acionamento dos estágios da ventoinha.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Radiador e eletroventilador (ventoinha)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Mangueiras do radiador e reservatório de expansão',
       (SELECT id FROM categoria_peca WHERE nome='Arrefecimento'),
       NULL,
       'Hyundai Mobis / Jahu',
       NULL,
       NULL,
       'Inspecionar ressecamento, inchaço ou trincas na tampa do radiador e nas mangueiras superior e inferior.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Mangueiras do radiador e reservatório de expansão' AND tipo_veiculo = 'HB20');

-- Freios
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Pastilhas de freio dianteiras (jogo)',
       (SELECT id FROM categoria_peca WHERE nome='Freios'),
       '58101-1SA00 (1.0) / 58101-1SA50 (1.6)',
       'Cobreq / Fras-le / Bosch',
       30000,
       NULL,
       'Referências comuns: Cobreq N-1286 (1.0) / N-1272 (1.6). Inspecionar espessura a cada 10.000 km.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Pastilhas de freio dianteiras (jogo)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Discos de freio dianteiros ventilados (par)',
       (SELECT id FROM categoria_peca WHERE nome='Freios'),
       '51712-1S300',
       'Fremax / TRW / Hipper Freios',
       60000,
       NULL,
       'Disco dianteiro ventilado 4 furos sem cubo; conferir espessura mínima e empenamento na troca de pastilhas.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Discos de freio dianteiros ventilados (par)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Lonas/sapatas, tambores e cilindros de freio traseiros',
       (SELECT id FROM categoria_peca WHERE nome='Freios'),
       '58305-1SA00',
       'Fras-le / Cobreq / TRW',
       60000,
       NULL,
       'Sistema traseiro a tambor com ABS. Fazer limpeza, inspeção e regulagem a cada 20.000 km.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Lonas/sapatas, tambores e cilindros de freio traseiros' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Flexíveis de freio (dianteiros / traseiros)',
       (SELECT id FROM categoria_peca WHERE nome='Freios'),
       NULL,
       'TRW / Norflex',
       NULL,
       NULL,
       'Inspecionar visualmente por rachaduras, ressecamento ou bolhas em todas as revisões de freio.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Flexíveis de freio (dianteiros / traseiros)' AND tipo_veiculo = 'HB20');

-- Suspensão
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Bieletas da barra estabilizadora dianteira (par)',
       (SELECT id FROM categoria_peca WHERE nome='Suspensão'),
       '54830-1S000',
       'Nakata / Cofap / TRW',
       40000,
       NULL,
       'Item clássico de desgaste no HB20; gera barulhos secos ("toc-toc") em paralelepípedos e pisos irregulares.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Bieletas da barra estabilizadora dianteira (par)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Amortecedores dianteiros + kit batente, coifa e coxim (par)',
       (SELECT id FROM categoria_peca WHERE nome='Suspensão'),
       '54650-1S000 / 54660-1S000',
       'Cofap / Monroe / Nakata',
       60000,
       NULL,
       'Suspensão dianteira tipo McPherson; trocar sempre o kit de batentes, coifas e coxins junto com os amortecedores.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Amortecedores dianteiros + kit batente, coifa e coxim (par)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Amortecedores traseiros + kit batente e coifa (par)',
       (SELECT id FROM categoria_peca WHERE nome='Suspensão'),
       '55300-1S000',
       'Cofap / Monroe / Nakata',
       60000,
       NULL,
       'Suspensão traseira por eixo de torção; verificar vazamentos de óleo e estabilidade em curvas.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Amortecedores traseiros + kit batente e coifa (par)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Bandejas dianteiras, buchas e pivôs de suspensão',
       (SELECT id FROM categoria_peca WHERE nome='Suspensão'),
       '54500-1S000 / 54501-1S000',
       'Nakata / Cofap / Axios',
       NULL,
       NULL,
       'Inspecionar folgas nos pivôs e trincas nas buchas das bandejas dianteiras a cada 20.000 km.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Bandejas dianteiras, buchas e pivôs de suspensão' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Rolamentos de roda (dianteiros / traseiros com ABS)',
       (SELECT id FROM categoria_peca WHERE nome='Suspensão'),
       '51720-02000',
       'SKF / Timken / INA',
       NULL,
       NULL,
       'Substituir em caso de ronco contínuo que varia com a velocidade ou folga na roda.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Rolamentos de roda (dianteiros / traseiros com ABS)' AND tipo_veiculo = 'HB20');

-- Direção
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Terminais de direção e barras axiais',
       (SELECT id FROM categoria_peca WHERE nome='Direção'),
       '56820-1S000 / 57724-1S000',
       'TRW / Nakata / Viemar',
       NULL,
       NULL,
       'Inspecionar folgas na direção e integridade das coifas da caixa sempre que realizar alinhamento.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Terminais de direção e barras axiais' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Caixa ou bomba de direção hidráulica',
       (SELECT id FROM categoria_peca WHERE nome='Direção'),
       '57700-1S000',
       'Hyundai Mobis / TRW',
       NULL,
       NULL,
       'Verificar vazamentos de fluido hidráulico, ruídos ao esterçar no batente ou peso excessivo no volante.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Caixa ou bomba de direção hidráulica' AND tipo_veiculo = 'HB20');

-- Transmissão
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Kit embreagem (disco, platô e rolamento)',
       (SELECT id FROM categoria_peca WHERE nome='Transmissão'),
       '41100-02510 (1.0) / 41100-26010 (1.6)',
       'Valeo / LuK / Sachs',
       90000,
       NULL,
       'Aplicável às versões com câmbio manual de 5 marchas; verificar também cilindro mestre e auxiliar hidráulico se o pedal pesar.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Kit embreagem (disco, platô e rolamento)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Juntas homocinéticas e coifas do semieixo',
       (SELECT id FROM categoria_peca WHERE nome='Transmissão'),
       NULL,
       'Nakata / Cofap / Spicer',
       NULL,
       NULL,
       'Verificar rasgos nas coifas para evitar perda de graxa, entrada de sujeira e estalos ao esterçar.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Juntas homocinéticas e coifas do semieixo' AND tipo_veiculo = 'HB20');

-- Elétrica
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Bateria 12V 50Ah (caixa alta — polo positivo direito)',
       (SELECT id FROM categoria_peca WHERE nome='Elétrica'),
       'M50JD / 45Ah–50Ah (Hatch) / 60Ah (HB20S)',
       'Moura / Heliar / Tudor',
       NULL,
       36,
       'HB20 2015 hatch utiliza bateria 45Ah/50Ah caixa alta (ex.: Moura M50JD); testar carga e alternador anualmente após 2 anos.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Bateria 12V 50Ah (caixa alta — polo positivo direito)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Alternador e motor de partida',
       (SELECT id FROM categoria_peca WHERE nome='Elétrica'),
       NULL,
       'Valeo / Bosch',
       NULL,
       NULL,
       'Revisar escovas, regulador de voltagem e automático de partida caso haja queda de tensão ou partida lenta.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Alternador e motor de partida' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Lâmpadas dos faróis (H4) e lanternas',
       (SELECT id FROM categoria_peca WHERE nome='Elétrica'),
       'H4 12V 60/55W (Farol Principal)',
       'Philips / Osram',
       NULL,
       NULL,
       'Farol principal do HB20 2015 usa lâmpada H4 (foco simples) ou H7/H1 conforme versão; lanternas e freio P21/5W.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Lâmpadas dos faróis (H4) e lanternas' AND tipo_veiculo = 'HB20');

-- Pneus e Rodas
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Pneus (175/70 R14 no 1.0 ou 185/60 R15 no 1.6/Style/Premium)',
       (SELECT id FROM categoria_peca WHERE nome='Pneus e Rodas'),
       '175/70 R14 / 185/60 R15',
       'Michelin / Pirelli / Goodyear / Continental',
       45000,
       60,
       'Calibragem típica: 32 PSI (conferir etiqueta na coluna da porta do motorista). Trocar ao atingir marca TWI (1,6 mm).',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Pneus (175/70 R14 no 1.0 ou 185/60 R15 no 1.6/Style/Premium)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Alinhamento, balanceamento e rodízio de pneus',
       (SELECT id FROM categoria_peca WHERE nome='Pneus e Rodas'),
       'Serviço Geometria / Rodízio',
       'Centro Automotivo',
       10000,
       12,
       'Evita desgaste irregular dos pneus, vibração no volante e sobrecarga na suspensão.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Alinhamento, balanceamento e rodízio de pneus' AND tipo_veiculo = 'HB20');

-- Escapamento
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Silencioso traseiro, intermediário e flexível do escapamento',
       (SELECT id FROM categoria_peca WHERE nome='Escapamento'),
       NULL,
       'Mastra / Tuper',
       NULL,
       NULL,
       'Inspecionar furos por corrosão, coxins de sustentação e ruídos sob o assoalho.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Silencioso traseiro, intermediário e flexível do escapamento' AND tipo_veiculo = 'HB20');

-- Carroceria/Acabamento
INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Palhetas do limpador de para-brisa (24" / 16" e traseira)',
       (SELECT id FROM categoria_peca WHERE nome='Carroceria/Acabamento'),
       '24" Motorista / 16" Passageiro',
       'Bosch Aerofit / Dyna',
       NULL,
       12,
       'Substituir anualmente ou ao apresentar trepidação e faixas de água no vidro.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Palhetas do limpador de para-brisa (24" / 16" e traseira)' AND tipo_veiculo = 'HB20');

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Higienização do ar-condicionado e carga de gás R134a',
       (SELECT id FROM categoria_peca WHERE nome='Carroceria/Acabamento'),
       'Gás R134a',
       'Oficina Ar-Condicionado',
       NULL,
       12,
       'Recomendado realizar junto com a troca do filtro de cabine para eliminar fungos, ácaros e mau odor.',
       'HB20'
WHERE NOT EXISTS (SELECT 1 FROM peca WHERE nome = 'Higienização do ar-condicionado e carga de gás R134a' AND tipo_veiculo = 'HB20');
