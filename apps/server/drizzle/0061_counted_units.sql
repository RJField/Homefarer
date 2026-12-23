-- Cloves, cans, bunches and the like are units now, not part of the name:
-- "3, cloves garlic" becomes "3 clove, garlic". Recipes, grocery lists and what
-- was bought change together, so meals already planned still match their lines.
CREATE FUNCTION pg_temp.counted_unit(word text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE regexp_replace(lower(word), '(\.|\([a-z]{1,2}\))$', '')
    WHEN 'clove' THEN 'clove' WHEN 'cloves' THEN 'clove' WHEN 'can' THEN 'can' WHEN 'cans' THEN 'can'
    WHEN 'tin' THEN 'can' WHEN 'tins' THEN 'can' WHEN 'jar' THEN 'jar' WHEN 'jars' THEN 'jar'
    WHEN 'packet' THEN 'packet' WHEN 'packets' THEN 'packet' WHEN 'bunch' THEN 'bunch' WHEN 'bunches' THEN 'bunch'
    WHEN 'head' THEN 'head' WHEN 'heads' THEN 'head' WHEN 'stalk' THEN 'stalk' WHEN 'stalks' THEN 'stalk'
    WHEN 'sprig' THEN 'sprig' WHEN 'sprigs' THEN 'sprig' WHEN 'slice' THEN 'slice' WHEN 'slices' THEN 'slice'
    WHEN 'stick' THEN 'stick' WHEN 'sticks' THEN 'stick' WHEN 'sheet' THEN 'sheet' WHEN 'sheets' THEN 'sheet'
    WHEN 'strip' THEN 'strip' WHEN 'strips' THEN 'strip' WHEN 'leaf' THEN 'leaf' WHEN 'leaves' THEN 'leaf'
    WHEN 'handful' THEN 'handful' WHEN 'handfuls' THEN 'handful' WHEN 'pinch' THEN 'pinch' WHEN 'pinches' THEN 'pinch'
    WHEN 'dash' THEN 'dash' WHEN 'dashes' THEN 'dash' WHEN 'zehe' THEN 'zehe' WHEN 'zehen' THEN 'zehe'
    WHEN 'dose' THEN 'dose' WHEN 'dosen' THEN 'dose' WHEN 'bund' THEN 'bund' WHEN 'becher' THEN 'becher'
    WHEN 'packung' THEN 'packung' WHEN 'packungen' THEN 'packung' WHEN 'päckchen' THEN 'päckchen' WHEN 'pck' THEN 'päckchen'
    WHEN 'scheibe' THEN 'scheibe' WHEN 'scheiben' THEN 'scheibe' WHEN 'prise' THEN 'prise' WHEN 'prisen' THEN 'prise'
    WHEN 'msp' THEN 'msp' END
$$;--> statement-breakpoint
-- The unit and the name left over, or no row when there's no counting word. "Whole cloves" are the spice.
CREATE FUNCTION pg_temp.split_counted(name text) RETURNS TABLE (unit text, rest text) LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN f.unit IS NOT NULL THEN f.unit ELSE pg_temp.counted_unit(f.last) END,
         CASE WHEN f.unit IS NOT NULL THEN f.after ELSE f.before END
  FROM (
    SELECT pg_temp.counted_unit(split_part(t.name, ' ', 1)) AS unit,
           regexp_replace(regexp_replace(t.name, '^\S+\s*', ''), '^of\s+', '', 'i') AS after,
           regexp_replace(t.name, '^.*\s', '') AS last,
           regexp_replace(t.name, '\s+\S+$', '') AS before
    FROM (SELECT trim(split_counted.name) AS name) t
  ) f
  WHERE (f.unit IS NOT NULL AND f.after <> '')
     OR (f.unit IS NULL AND f.last ~* '^(cloves?|stalks?|sprigs?|bunch(es)?)$'
         AND f.before <> '' AND f.before !~* '^(whole|dried|ground|fresh|large|small)$')
$$;--> statement-breakpoint
UPDATE recipe_ingredient i SET unit = s.unit, name = s.rest
FROM recipe_ingredient o CROSS JOIN LATERAL pg_temp.split_counted(o.name) s
WHERE o.id = i.id AND i.quantity IS NOT NULL AND (i.unit IS NULL OR i.unit = 'piece');--> statement-breakpoint
-- Something typed by hand only counts when the word agrees with the number: "2 can openers" are openers.
CREATE TEMP TABLE counted_line ON COMMIT DROP AS
SELECT l.id, s.unit, s.rest FROM list_item l CROSS JOIN LATERAL pg_temp.split_counted(l.text) s
WHERE l.quantity IS NOT NULL AND (l.unit IS NULL OR l.unit = 'piece')
  AND (l.source <> 'manual' OR l.quantity <= 1 OR lower(split_part(l.text, ' ', 1)) <> s.unit);--> statement-breakpoint
UPDATE list_item_contribution c SET unit = l.unit
FROM counted_line l WHERE c.list_item_id = l.id AND c.quantity IS NOT NULL AND (c.unit IS NULL OR c.unit = 'piece');--> statement-breakpoint
UPDATE list_item i SET unit = l.unit, text = l.rest FROM counted_line l WHERE i.id = l.id;--> statement-breakpoint
UPDATE purchase p SET unit = s.unit, name = s.rest
FROM purchase o CROSS JOIN LATERAL pg_temp.split_counted(o.name) s
WHERE o.id = p.id AND p.quantity IS NOT NULL AND (p.unit IS NULL OR p.unit = 'piece');--> statement-breakpoint
UPDATE meal_plan_entry m SET bought = (
  SELECT jsonb_agg(CASE WHEN s.unit IS NULL THEN b.g ELSE b.g || jsonb_build_object('text', s.rest, 'unit', s.unit) END ORDER BY b.n)
  FROM jsonb_array_elements(m.bought) WITH ORDINALITY b(g, n)
  LEFT JOIN LATERAL pg_temp.split_counted(b.g->>'text') s
    ON b.g->>'quantity' IS NOT NULL AND coalesce(b.g->>'unit', 'piece') = 'piece'
) WHERE jsonb_array_length(m.bought) > 0;--> statement-breakpoint
-- What was at home stays left off under its new name. The old one stays too, for ingredients with no amount.
UPDATE meal_plan_entry m SET skip_keys = m.skip_keys || k.more
FROM (
  SELECT e.id, array_agg(DISTINCT s.rest) AS more
  FROM meal_plan_entry e CROSS JOIN LATERAL unnest(e.skip_keys) key CROSS JOIN LATERAL pg_temp.split_counted(key) s
  WHERE NOT s.rest = ANY (e.skip_keys) GROUP BY e.id
) k WHERE k.id = m.id;--> statement-breakpoint
DROP FUNCTION pg_temp.split_counted(text);--> statement-breakpoint
DROP FUNCTION pg_temp.counted_unit(text);
