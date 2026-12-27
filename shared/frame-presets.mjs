// Starting layouts, not a guarantee of acceptance by every publishing surface.
export const FRAME_PRESETS = [
  {id:'16:9',width:1920,height:1080,title:'YouTube landscape',description:'Widescreen videos, tutorials and standard YouTube uploads.'},
  {id:'9:16',width:1080,height:1920,title:'Reels, Shorts & Stories',description:'Full-height vertical video for Instagram Reels, YouTube Shorts and Stories.'},
  {id:'1:1',width:1080,height:1080,title:'Square posts',description:'Square Instagram and Facebook feed layouts. 9:9 is the same shape as 1:1.'},
  {id:'4:5',width:1080,height:1350,title:'Portrait feed posts',description:'A taller Instagram or Facebook feed layout. Choose 9:16 for full-screen Reels.'},
  {id:'3:4',width:1080,height:1440,title:'Tall portrait',description:'Portrait compositions and photo-style layouts. Check the destination preview for video cropping.'},
  {id:'4:3',width:1440,height:1080,title:'Classic landscape',description:'Older footage, presentations and a traditional TV frame.'},
  {id:'3:2',width:1620,height:1080,title:'Landscape photo layout',description:'Photo-based videos and moderately wide compositions.'},
  {id:'2:3',width:1080,height:1620,title:'Portrait photo layout',description:'Tall photo-based videos and poster-style compositions.'},
  {id:'21:9',width:2520,height:1080,title:'Ultrawide',description:'Cinematic compositions and ultrawide screens. Expect padding on many phones.'},
  {id:'1.91:1',width:1910,height:1000,title:'Wide social layout',description:'Wide feed and link-style compositions. Check the chosen placement before posting.'},
];

export function frameSettings(id='original',fit='contain') {
  const preset=FRAME_PRESETS.find(p=>p.id===id);
  if(id!=='original'&&!preset)throw new Error('Choose a supported frame ratio.');
  if(!['contain','cover'].includes(fit))throw new Error('Choose fit or fill for the video frame.');
  return {id,fit,...(preset?{width:preset.width,height:preset.height}:{})};
}

// Platform-oriented selector options mapping Instagram, YouTube & social surfaces to exact frame dimensions.
export const PLATFORM_TARGETS = [
  { key: 'original', platform: 'Original', name: 'Keep source dimensions', frameId: 'original', width: 0, height: 0, maxRecommendedSec: 10800, note: 'No aspect-ratio change; uses source dimensions.' },
  { key: 'ig-reels', platform: 'Instagram', name: 'Instagram Reels', frameId: '9:16', width: 1080, height: 1920, maxRecommendedSec: 90, note: 'Vertical 9:16. Best for Reels tab (up to 90s recommended; API supports up to 15 min).' },
  { key: 'ig-stories', platform: 'Instagram', name: 'Instagram Stories', frameId: '9:16', width: 1080, height: 1920, maxRecommendedSec: 60, note: 'Full-screen vertical 9:16 Story layout (60s per Story card).' },
  { key: 'ig-portrait', platform: 'Instagram', name: 'Instagram Portrait Feed', frameId: '4:5', width: 1080, height: 1350, maxRecommendedSec: 180, note: 'Tall 4:5 feed post — maximizes screen space in the Instagram feed.' },
  { key: 'ig-square', platform: 'Instagram', name: 'Instagram Square Post', frameId: '1:1', width: 1080, height: 1080, maxRecommendedSec: 180, note: 'Classic 1:1 square feed post (same as 9:9).' },
  { key: 'ig-landscape', platform: 'Instagram', name: 'Instagram Landscape Feed', frameId: '1.91:1', width: 1910, height: 1000, maxRecommendedSec: 180, note: 'Wide horizontal feed layout.' },
  { key: 'yt-video', platform: 'YouTube', name: 'YouTube Landscape (1080p)', frameId: '16:9', width: 1920, height: 1080, maxRecommendedSec: 10800, note: 'Standard 16:9 YouTube upload, tutorials & long-form videos.' },
  { key: 'yt-shorts', platform: 'YouTube', name: 'YouTube Shorts', frameId: '9:16', width: 1080, height: 1920, maxRecommendedSec: 180, note: 'Vertical 9:16 YouTube Shorts (up to 3 minutes).' },
  { key: 'yt-cinema', platform: 'YouTube', name: 'YouTube Ultrawide / Cinema', frameId: '21:9', width: 2520, height: 1080, maxRecommendedSec: 10800, note: 'Cinematic 21:9 widescreen composition.' },
  { key: 'social-4-3', platform: 'Other', name: 'Classic 4:3 Presentation', frameId: '4:3', width: 1440, height: 1080, maxRecommendedSec: 10800, note: 'Traditional TV, lecture & presentation frame.' },
  { key: 'social-3-4', platform: 'Other', name: 'Tall 3:4 Portrait', frameId: '3:4', width: 1080, height: 1440, maxRecommendedSec: 180, note: 'Tall portrait photo-style composition.' },
  { key: 'social-3-2', platform: 'Other', name: 'Photo Landscape (3:2)', frameId: '3:2', width: 1620, height: 1080, maxRecommendedSec: 10800, note: 'DSLR photo-based landscape video.' },
  { key: 'social-2-3', platform: 'Other', name: 'Photo Portrait (2:3)', frameId: '2:3', width: 1080, height: 1620, maxRecommendedSec: 180, note: 'Poster-style tall portrait video.' },
];
