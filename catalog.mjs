export const tools = [
  { path: '/download/photos', title: 'Social photo downloader', category: 'Download', kind: 'photos', description: 'Find public images from supported social posts in the shared downloader.' },
  { path: '/convert/image', title: 'Image converter', category: 'Images', kind: 'image', description: 'Convert images to PNG, JPG or WebP in your browser.' },
  ...[['png','jpg'],['jpg','png'],['png','webp'],['webp','png'],['webp','jpg'],['jpg','webp']].map(([from,to]) => ({
    path: '/convert/' + from + '-to-' + to, title: from.toUpperCase() + ' to ' + to.toUpperCase(),
    category: 'Images', kind: 'image', from, to, description: 'Convert an image to ' + to.toUpperCase() + ' on your device.'
  })),
  { path: '/convert/media', title: 'Audio and video converter', category: 'Media', kind: 'media', description: 'Convert an audio or video file to a supported format.' },
  ...[['mp4','mp3'],['wav','mp3'],['mp3','wav'],['mp4','webm'],['mov','mp4'],['mp4','gif'],['flac','mp3'],['ogg','mp3'],['m4a','mp3'],['mp3','flac'],['webm','mp4']].map(([from,to]) => ({
    path: '/convert/' + from + '-to-' + to, title: from.toUpperCase() + ' to ' + to.toUpperCase(),
    category: 'Media', kind: 'media', from, to, description: 'Convert a ' + from.toUpperCase() + ' file to ' + to.toUpperCase() + ' using the server.'
  })),
  ...[
    ['json-to-csv','JSON to CSV','json-csv'], ['csv-to-json','CSV to JSON','csv-json'],
    ['json-formatter','JSON formatter','json-format'], ['json-minifier','JSON minifier','json-minify'],
    ['base64','Base64 encoder and decoder','base64'], ['url-encoder','URL encoder and decoder','url'],
    ['xml-to-json','XML to JSON','xml-json'], ['json-to-xml','JSON to XML','json-xml']
  ].map(([slug,title,operation]) => ({
    path: '/convert/' + slug, title, category: 'Text', kind: 'text', operation,
    description: 'Transform text privately in your browser.'
  }))
];
