"""Utility functions for stream overlays."""


def create_topbar_markdown(overlay_name: str, base_path: str) -> str:
    """Create header, link and markdown block for the topbar.

    Args:
    ----
        overlay_name (str): Name of the overlay.
        base_path (str): Base path for the overlay.

    Returns:
    -------
        str: Markdown block for the topbar.

    """
    topbar_markdown: str = "## Topbar\n"
    topbar_markdown += (
        f"- <a href='{base_path}/topbar' target='_blank'>"
        f"{overlay_name} Overlay - Topbar</a>\n"
    )
    return topbar_markdown


def create_nodes_markdown(overlay_name: str, base_path: str, num_nodes: int) -> str:
    """Create header, links and markdown block for each node overlay (or mock nodes).

    Args:
    ----
        overlay_name (str): Name of the overlay.
        base_path (str): Base path for the overlay.
        num_nodes (int): Number of nodes.

    Returns:
    -------
        str: Markdown block for the nodes.

    """
    nodes_markdown: str = "## Nodes\n"
    for i in range(num_nodes):
        nodes_markdown += (
            f"- <a href='{base_path}/node/{i + 1}' target='_blank'>"
            f"{overlay_name} Overlay - Node {i + 1}</a>\n"
        )
    return nodes_markdown


def create_leaderboard_markdown(
    overlay_name: str,
    base_path: str,
    race_classes: list,
) -> str:
    """Create leaderboard markdown block.

    Args:
    ----
        overlay_name (str): Name of the overlay.
        base_path (str): Base path for the overlay.
        race_clases (list): All available race classes.

    Returns:
    -------
        str: Markdown block for the leaderboard.

    """
    leaderboard_markdown: str = "## Leaderboard / Class\n"
    # Create links for overall and class leaderboards
    leaderboard_markdown += (
        f"- <a href='{base_path}/leaderboard/0/overall' target='_blank'>"
        f"{overlay_name} Overlay - Current / Overall Leaderboard</a>\n"
    )
    leaderboard_markdown += (
        f"- <a href='{base_path}/leaderboard/0/class' target='_blank'>"
        f"{overlay_name} Overlay - Current Class</a>\n"
    )
    leaderboard_markdown += (
        f"- <a href='{base_path}/leaderboard/0/all_heats' target='_blank'>"
        f"{overlay_name} Overlay - Current Class / All Heats</a>\n"
    )

    # Create link for specific class
    for race_class in race_classes:
        leaderboard_markdown += (
            f"- <a href='{base_path}/leaderboard/{race_class.id}/class'"
            f"target='_blank'>{overlay_name} Overlay - Class / {race_class.name}</a>\n"
        )
        leaderboard_markdown += (
            f"- <a href='{base_path}/leaderboard/{race_class.id}/all_heats'"
            f"target='_blank'>{overlay_name} Overlay - All Heats / {race_class.name}</a>\n"
        )
    return leaderboard_markdown


def create_heat_markdown(
    overlay_name: str,
    base_path: str,
    show_last_heat_results: bool = False,
    show_all_heats: bool = False,
    show_lap_progress: bool = False,
    show_heat_schedule: bool = False,
) -> str:
    """Create markdown link for the upcoming heat overlay.

    Args:
    ----
        overlay_name (str): Name of the overlay.
        base_path (str): Base path for the overlay.

    Returns:
    -------
        str: Markdown block containing the heat overlay link.

    """
    heat_markdown: str = "## Heat\n"
    heat_markdown += (
        f"- <a href='{base_path}/heat/upcoming' target='_blank'>"
        f"{overlay_name} Overlay - Upcoming Heat</a>\n"
    )
    if show_last_heat_results:
        heat_markdown += (
            f"- <a href='{base_path}/heat/last_heat_results' target='_blank'>"
            f"{overlay_name} Overlay - Last Heat Results</a>\n"
        )
    if show_all_heats:
        heat_markdown += (
            f"- <a href='{base_path}/heat/all_heats' target='_blank'>"
            f"{overlay_name} Overlay - All Heats</a>\n"
        )
    if show_lap_progress:
        heat_markdown += (
            f"- <a href='{base_path}/heat/lap_progress' target='_blank'>"
            f"{overlay_name} Overlay - Lap Progress</a>\n"
        )
    if show_heat_schedule:
        heat_markdown += (
            f"- <a href='{base_path}/heat/schedule' target='_blank'>"
            f"{overlay_name} Overlay - Heat Schedule</a>\n"
        )
    return heat_markdown
