import os
import urllib.request
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request
from bs4 import BeautifulSoup
import time

app = Flask(__name__)

# Cache configuration
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
_cache = {
    "data": None,
    "timestamp": 0,
    "expiry": 300 # 5 minutes default cache
}

def parse_feed_xml(xml_data):
    """
    Parses BigQuery release notes XML feed and extracts structured updates.
    """
    root = ET.fromstring(xml_data)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries = []
    for entry in root.findall('atom:entry', ns):
        title = entry.find('atom:title', ns).text
        updated = entry.find('atom:updated', ns).text
        link_elem = entry.find("atom:link[@rel='alternate']", ns)
        link = link_elem.get('href') if link_elem is not None else ""
        content_elem = entry.find('atom:content', ns)
        content_html = content_elem.text if content_elem is not None else ""
        
        soup = BeautifulSoup(content_html, 'html.parser')
        
        # Group items by their h3 headers (which represent update types)
        parsed_updates = []
        current_type = "Update"
        current_html_parts = []
        
        # Loop through elements inside the body
        for child in soup.children:
            if child.name in ['h3', 'h4']:
                # Save previous update if it has content
                if current_html_parts:
                    html_content = "".join(str(c) for c in current_html_parts).strip()
                    text_content = BeautifulSoup(html_content, 'html.parser').get_text(separator=' ').strip()
                    parsed_updates.append({
                        "type": current_type,
                        "html": html_content,
                        "text": text_content
                    })
                    current_html_parts = []
                current_type = child.get_text().strip()
            elif child.name is not None:
                current_html_parts.append(child)
        
        # Save the final update
        if current_html_parts:
            html_content = "".join(str(c) for c in current_html_parts).strip()
            text_content = BeautifulSoup(html_content, 'html.parser').get_text(separator=' ').strip()
            parsed_updates.append({
                "type": current_type,
                "html": html_content,
                "text": text_content
            })
            
        # Fallback if no h3 elements exist
        if not parsed_updates and content_html.strip():
            text_content = soup.get_text(separator=' ').strip()
            parsed_updates.append({
                "type": "General",
                "html": content_html,
                "text": text_content
            })
            
        entries.append({
            "date": title,
            "updated": updated,
            "link": link,
            "updates": parsed_updates
        })
        
    return entries

def get_release_notes(force_refresh=False):
    """
    Fetches the release notes, utilizing a cache to avoid spamming the upstream server.
    """
    now = time.time()
    if not force_refresh and _cache["data"] and (now - _cache["timestamp"] < _cache["expiry"]):
        return _cache["data"], "cache"
        
    try:
        req = urllib.request.Request(FEED_URL, headers={'User-Agent': 'Mozilla/5.0 BigQueryReleaseNotesNotifier/1.0'})
        with urllib.request.urlopen(req, timeout=10) as response:
            xml_data = response.read()
        
        parsed_entries = parse_feed_xml(xml_data)
        
        # Update cache
        _cache["data"] = parsed_entries
        _cache["timestamp"] = now
        return parsed_entries, "network"
    except Exception as e:
        # Fallback to cache on network failure if available
        if _cache["data"]:
            return _cache["data"], "fallback_cache"
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def api_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        entries, source = get_release_notes(force_refresh=force_refresh)
        return jsonify({
            "success": True,
            "source": source,
            "last_updated": _cache["timestamp"],
            "entries": entries
        })
    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500

if __name__ == '__main__':
    # Run in development mode on port 5001
    app.run(host='0.0.0.0', port=5001, debug=True)
