import React from 'react';
import { Text as NativeText } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getFontFamilyForLanguage } from '../i18n';

const LocalizedText = React.forwardRef(({ style, ...props }, ref) => {
  const { i18n } = useTranslation();
  const fontFamily = getFontFamilyForLanguage(i18n.language);

  return (
    <NativeText
      ref={ref}
      {...props}
      style={fontFamily ? [style, { fontFamily }] : style}
    />
  );
});

LocalizedText.displayName = 'LocalizedText';

export default LocalizedText;
