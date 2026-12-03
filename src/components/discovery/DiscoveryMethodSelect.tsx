import { Alert, Checkbox, Divider, Stack, Text, TextInput } from '@mantine/core';
import { IconAlertCircle, IconAlertTriangle } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { StoredDevice } from '../../types/device';
import type { DiscoveryMethod } from '../../types/discovery';
import { parseCidrPrefix } from '../../utils/cidr';
import { ManualAddForm } from './ManualAddForm';
import { SubnetAutoDetect } from './SubnetAutoDetect';

interface DiscoveryMethodSelectProps {
  methods: DiscoveryMethod[];
  onMethodsChange: (methods: DiscoveryMethod[]) => void;
  cidr: string;
  onCidrChange: (cidr: string) => void;
  onManualDevice: (device: StoredDevice) => void;
}

export function DiscoveryMethodSelect({
  methods,
  onMethodsChange,
  cidr,
  onCidrChange,
  onManualDevice,
}: DiscoveryMethodSelectProps) {
  const { t } = useTranslation('discovery');

  function toggle(method: DiscoveryMethod) {
    if (methods.includes(method)) {
      onMethodsChange(methods.filter((m) => m !== method));
    } else {
      onMethodsChange([...methods, method]);
    }
  }

  const showScan = methods.includes('scan');
  const showManual = methods.includes('manual');

  // Empty and malformed values are different problems for the user, so they get
  // different messages instead of a silently skipped scan.
  const cidrEmpty = cidr.trim().length === 0;
  const prefixLen = cidrEmpty ? null : parseCidrPrefix(cidr);
  const cidrInvalid = !cidrEmpty && prefixLen === null;
  // prefix < 16 → > 65 534 hosts → hard cap (matches Rust)
  const cidrTooLarge = prefixLen !== null && prefixLen < 16;
  // prefix < 19 → > 8192 hosts → warn (slow scan)
  const cidrLarge = prefixLen !== null && prefixLen >= 16 && prefixLen < 19;

  return (
    <Stack gap="md">
      <Checkbox
        label={t('methods.mdns')}
        checked={methods.includes('mdns')}
        onChange={() => toggle('mdns')}
      />

      <Stack gap="xs">
        <Checkbox label={t('methods.scan')} checked={showScan} onChange={() => toggle('scan')} />
        {showScan && (
          <>
            <TextInput
              ml="xl"
              placeholder="192.168.1.0/24"
              label={t('form.cidr')}
              value={cidr}
              onChange={(e) => onCidrChange(e.currentTarget.value)}
              error={
                cidrEmpty
                  ? t('form.cidrRequired')
                  : cidrInvalid
                    ? t('form.cidrInvalid')
                    : cidrTooLarge
                      ? t('form.cidrTooLarge')
                      : undefined
              }
            />
            {cidrLarge && (
              <Alert color="orange" icon={<IconAlertTriangle size={16} />} ml="xl">
                {t('form.cidrLargeWarning')}
              </Alert>
            )}
            {cidrTooLarge && (
              <Alert color="red" icon={<IconAlertCircle size={16} />} ml="xl">
                {t('form.cidrTooLarge')}
              </Alert>
            )}
            <div style={{ marginLeft: '1.5rem' }}>
              <SubnetAutoDetect onCidrChange={onCidrChange} />
            </div>
          </>
        )}
      </Stack>

      <Stack gap="xs">
        <Checkbox
          label={t('methods.manual')}
          checked={showManual}
          onChange={() => toggle('manual')}
        />
        {showManual && (
          <>
            <Divider />
            <Text size="sm" fw={500}>
              {t('methods.manual')}
            </Text>
            <ManualAddForm onDeviceFound={onManualDevice} />
          </>
        )}
      </Stack>
    </Stack>
  );
}
