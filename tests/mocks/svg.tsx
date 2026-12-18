import React from 'react';

type Callback = (...args: any[]) => void;

export interface StorageItem {
  content: string;
  queue: Callback[];
  status: string;
}

export const cacheStore: { [key: string]: StorageItem } = Object.create(null);

const SVG_FILE_NAME_REGEX = /.\/([^/]+)\.svg$/;

const InlineSVG = ({ src }: { src: string }) => {
  const testId = src.match(SVG_FILE_NAME_REGEX)?.[1] ?? src;
  return <svg xmlns="http://www.w3.org/2000/svg" data-testid={testId} viewBox="0 0 24 24" />;
};

export default InlineSVG;
