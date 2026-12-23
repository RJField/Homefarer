import {
  MANAGED_MODELS,
  SELF_PROVIDERS,
  selfProvider,
  type HouseholdAiMode,
  type HouseholdAiSettings,
  type SelfProvider,
} from '@homefarer/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { KeyboardSpace, useBottomInset } from '@/components/keyboard-space';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ErrorText, Loading, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { keys } from '@/lib/queries';

export const aiSettingsKey = (householdId: string) => ['householdAi', householdId] as const;

/**
 * Advanced AI settings, for the household's owner: Homefarer managed (the
 * server's AI, with a pick of Claude model) or self managed (the household's
 * own account: an API key, a linked OpenRouter account, or a server of its
 * own). Saving an own AI checks it answers first, so a wrong key shows here.
 */
export function AiSettingsSheet({ householdId, visible, onClose }: { householdId: string; visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const bottomInset = useBottomInset();
  const settings = useQuery({ queryKey: aiSettingsKey(householdId), queryFn: () => api.householdAiSettings(householdId), enabled: visible });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.scrim} />
      <KeyboardSpace style={styles.anchor}>
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: bottomInset + Spacing.three }]}>
          <ThemedText type="subtitle" style={styles.title} accessibilityRole="header">
            Advanced AI settings
          </ThemedText>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {settings.data ? (
              // Starts again on the side in use whenever that changes.
              <Settings key={settings.data.mode} householdId={householdId} settings={settings.data} />
            ) : settings.error ? (
              <ErrorText error={settings.error} />
            ) : (
              <Loading />
            )}
          </ScrollView>
          <Button kind="secondary" title="Done" onPress={onClose} />
        </View>
      </KeyboardSpace>
    </Modal>
  );
}

function Settings({ householdId, settings }: { householdId: string; settings: HouseholdAiSettings }) {
  const qc = useQueryClient();
  // Which side is showing. Picking "Self managed" without an own AI saved only shows the form; saving switches.
  const [showing, setShowing] = useState<HouseholdAiMode>(settings.mode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  /** Whether it saved. */
  async function change(save: () => Promise<HouseholdAiSettings>): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      qc.setQueryData(aiSettingsKey(householdId), await save());
      await qc.invalidateQueries({ queryKey: keys.me });
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function pick(mode: HouseholdAiMode) {
    setShowing(mode);
    setError(null);
    // Switch straight away when there's something to switch to.
    if (mode === settings.mode) return;
    if (mode === 'managed' && settings.server.managed) change(() => api.setHouseholdAiMode(householdId, 'managed'));
    if (mode === 'self' && settings.self) change(() => api.setHouseholdAiMode(householdId, 'self'));
  }

  return (
    <>
      <View style={styles.row}>
        <Chip label="Homefarer managed" selected={showing === 'managed'} onPress={() => pick('managed')} />
        <Chip label="Self managed" selected={showing === 'self'} onPress={() => pick('self')} />
      </View>
      {showing === 'managed' ? (
        <Managed settings={settings} busy={busy} onPick={(model) => change(() => api.setManagedModel(householdId, model))} />
      ) : (
        <SelfManaged householdId={householdId} settings={settings} busy={busy} change={change} />
      )}
      <ErrorText error={error} />
    </>
  );
}

function Managed({
  settings,
  busy,
  onPick,
}: {
  settings: HouseholdAiSettings;
  busy: boolean;
  onPick: (model: (typeof MANAGED_MODELS)[number]['id']) => void;
}) {
  if (!settings.server.managed) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        This server has no Homefarer AI set up. Use your own under Self managed, or ask whoever runs the server to add one.
      </ThemedText>
    );
  }
  return (
    <View style={styles.section}>
      <ThemedText type="small" themeColor="textSecondary">
        {settings.mode === 'managed'
          ? 'In use. Homefarer runs the AI for you, so there are no keys or accounts to look after.'
          : "Not in use. Pick it to use Homefarer's AI again; your own stays saved for later."}
      </ThemedText>
      {settings.server.managedModels ? (
        <View style={styles.options}>
          <ThemedText type="smallBold">Model</ThemedText>
          {MANAGED_MODELS.map((m) => {
            const selected = settings.managedModel === m.id;
            return (
              <Option key={m.id} title={m.label} detail={m.blurb} selected={selected} onPress={() => !busy && !selected && onPick(m.id)} />
            );
          })}
        </View>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          It uses the one model this server is set up with.
        </ThemedText>
      )}
    </View>
  );
}

function SelfManaged({
  householdId,
  settings,
  busy,
  change,
}: {
  householdId: string;
  settings: HouseholdAiSettings;
  busy: boolean;
  change: (save: () => Promise<HouseholdAiSettings>) => Promise<boolean>;
}) {
  const saved = settings.self;
  const offered = SELF_PROVIDERS.filter((p) => p.id !== 'custom' || settings.server.policy === 'any');
  const [provider, setProvider] = useState<SelfProvider>(saved?.provider ?? offered[0]!.id);
  const info = selfProvider(provider);
  const same = saved?.provider === provider;
  const [model, setModel] = useState(same ? saved.model : info.defaultModel);
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState(same ? (saved.baseUrl ?? '') : '');
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<unknown>(null);
  const qc = useQueryClient();

  if (settings.server.policy === 'off') {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Whoever runs this server hasn&apos;t allowed households to bring their own AI.
      </ThemedText>
    );
  }

  function choose(id: SelfProvider) {
    setProvider(id);
    const keep = saved?.provider === id;
    setModel(keep ? saved.model : selfProvider(id).defaultModel);
    setBaseUrl(keep ? (saved.baseUrl ?? '') : '');
    setApiKey('');
  }

  const keyKept = same && saved.keyHint && !apiKey;
  const canSave = model.trim() && (provider === 'custom' ? baseUrl.trim() : apiKey.trim() || keyKept);

  function save() {
    change(() =>
      api.saveSelfAi(householdId, {
        provider,
        model: model.trim(),
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        ...(provider === 'custom' ? { baseUrl: baseUrl.trim() } : {}),
      }),
    ).then((ok) => ok && setApiKey(''));
  }

  async function linkOpenRouter() {
    if (linking) return;
    setLinking(true);
    setLinkError(null);
    try {
      const returnTo = Platform.OS === 'web' ? `${window.location.origin}/household?ai=openrouter` : Linking.createURL('/household');
      const { url } = await api.linkOpenRouter(householdId, model.trim() || info.defaultModel, returnTo);
      if (Platform.OS === 'web') {
        window.location.assign(url);
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(url, returnTo);
      if (result.type === 'success' && result.url.includes('ai=link-failed')) setLinkError(new Error("OpenRouter didn't connect. Try again."));
      await Promise.all([qc.invalidateQueries({ queryKey: aiSettingsKey(householdId) }), qc.invalidateQueries({ queryKey: keys.me })]);
    } catch (e) {
      setLinkError(e);
    } finally {
      setLinking(false);
    }
  }

  return (
    <View style={styles.section}>
      <ThemedText type="small" themeColor="textSecondary">
        {settings.mode === 'self' && saved
          ? `In use: ${selfProvider(saved.provider).label}, ${saved.model}${saved.linked ? ', linked account' : saved.keyHint ? `, key ending ${saved.keyHint}` : ''}. Recipe text and chat messages go to it under your account, on your bill, and its terms apply.`
          : "Use your household's own AI account. Recipe text and chat messages then go to it under your account, on your bill, and its terms apply. Homefarer's AI is never used instead."}
      </ThemedText>

      <View style={styles.options}>
        <ThemedText type="smallBold">Provider</ThemedText>
        <View style={styles.wrap}>
          {offered.map((p) => (
            <Chip key={p.id} label={p.label} selected={provider === p.id} onPress={() => choose(p.id)} />
          ))}
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {info.keyHelp}
        </ThemedText>
      </View>

      {info.link === 'oauth' ? (
        <View style={styles.options}>
          <Button title={same && saved.linked ? 'Link OpenRouter again' : 'Sign in with OpenRouter'} busy={linking} disabled={busy} onPress={linkOpenRouter} />
          <ErrorText error={linkError} />
        </View>
      ) : null}

      {provider === 'custom' ? (
        <TextField
          label="Server address"
          value={baseUrl}
          onChangeText={setBaseUrl}
          placeholder="http://192.168.1.20:11434/v1"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
      ) : null}
      <TextField
        label={info.link === 'oauth' ? 'Or paste an API key' : provider === 'custom' ? 'API key, if your server needs one' : 'API key'}
        value={apiKey}
        onChangeText={setApiKey}
        placeholder={keyKept ? `Saved key ending ${saved.keyHint}` : 'Paste your key'}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TextField
        label="Model"
        value={model}
        onChangeText={setModel}
        placeholder={provider === 'custom' ? 'qwen3:8b' : info.defaultModel}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Button title="Check and use" busy={busy} disabled={!canSave} onPress={save} />
      {saved ? (
        <Button
          kind="danger"
          title="Remove our own AI"
          disabled={busy}
          onPress={() => change(() => api.forgetSelfAi(householdId))}
        />
      ) : null}
    </View>
  );
}

function Option({ title, detail, selected, onPress }: { title: string; detail: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.option, { borderColor: selected ? theme.tint : theme.border, borderWidth: selected ? 2 : 1 }]}>
      <ThemedText type="smallBold">{selected ? `✓ ${title}` : title}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {detail}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  anchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  title: { fontSize: 22, lineHeight: 28 },
  scroll: { flexGrow: 0 },
  body: { gap: Spacing.three },
  row: { flexDirection: 'row', gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  section: { gap: Spacing.three },
  options: { gap: Spacing.two },
  option: { borderWidth: 1, borderRadius: 12, padding: Spacing.two + Spacing.one, gap: Spacing.half },
});
